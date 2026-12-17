import { Activity, useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { AppLayout } from "./components/AppLayout";
import type { AppPage } from "./components/Sidebar";
import { UpdateProvider } from "./components/UpdateProvider";
import { SetupWizard } from "./components/setup/SetupWizard";
import { useSetupWizardOnLaunch } from "./hooks/useSetupWizardOnLaunch";
import { useSpeechModelDownload } from "./hooks/useSpeechModelDownload";
import { HomePage } from "./pages/HomePage";
import { MeetingsPage } from "./pages/MeetingsPage";
import { SettingsPage } from "./pages/SettingsPage";
import { TranscribePage } from "./pages/TranscribePage";
import { autoStopNoticeMessage, finalizeAutoStoppedMeeting } from "./lib/auto-stop";
import type { FollowUpSeed } from "./lib/meetings";
import { markOnboardingSeen } from "./lib/onboarding";
import type { WizardStep } from "./lib/setup-wizard";
import { EVENT_TRANSCRIPTION_STATUS } from "./lib/tauri-events";
import { trackEvent } from "./lib/telemetry";
import type { TranscriptionStatusPayload } from "./lib/transcript-types";
import { meetingKeys } from "./models/Meeting";

function App() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState<AppPage>("home");
  const lastMainPageRef = useRef<Exclude<AppPage, "settings">>("home");
  const [arrivedMeetingId, setArrivedMeetingId] = useState<string | null>(null);
  const [skipAutoSummaryNotice, setSkipAutoSummaryNotice] = useState(false);
  const [autoStopNotice, setAutoStopNotice] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [starting, setStarting] = useState(false);
  const startMeetingRef = useRef<(() => void) | null>(null);
  const stopMeetingRef = useRef<(() => void) | null>(null);
  const followUpSeedRef = useRef<FollowUpSeed | null>(null);
  const lastAutoStoppedMeetingIdRef = useRef<string | null>(null);
  // First-run setup on Home: decided once at launch, ended by starting a meeting.
  // Returning users who only need the updated speech model jump straight to the
  // model step and then back to the summary/Home.
  const wizardLaunch = useSetupWizardOnLaunch();
  const speechModel = useSpeechModelDownload();
  const [wizardStep, setWizardStep] = useState<WizardStep>("welcome");
  const [wizardDone, setWizardDone] = useState(false);
  const [wizardReopened, setWizardReopened] = useState(false);
  const initializedLaunchStepRef = useRef(false);
  useEffect(() => {
    if (!wizardLaunch || initializedLaunchStepRef.current) return;
    initializedLaunchStepRef.current = true;
    if (wizardLaunch.modelUpgradeOnly) {
      setWizardStep("model");
    }
  }, [wizardLaunch]);
  const modelUpgradeOnly = Boolean(wizardLaunch?.modelUpgradeOnly && !wizardReopened);
  const wizardActive = (wizardLaunch?.show === true || wizardReopened) && !wizardDone;
  const finishWizard = useCallback(() => {
    markOnboardingSeen();
    setWizardDone(true);
    setWizardReopened(false);
    trackEvent("onboarding_completed");
  }, []);
  const openSetupSummary = useCallback(() => {
    setWizardStep("ready");
    setWizardDone(false);
    setWizardReopened(true);
  }, []);
  const handleLiveSessionChange = useCallback(
    (session: { listening: boolean; loading: boolean }) => {
      setListening(session.listening);
      setStarting(session.loading);
    },
    [],
  );

  const navigate = useCallback((next: AppPage) => {
    if (next !== "settings") {
      lastMainPageRef.current = next;
    }
    setPage((prev) => {
      if (prev !== next) {
        trackEvent("page_viewed", { page: next });
      }
      return next;
    });
  }, []);

  // Listen at the root so auto-stops (lid closed or 2-hour cap) still finalize
  // the meeting and update the sidebar when TranscribePage is hidden by <Activity>.
  useEffect(() => {
    let cancelled = false;
    let unlisten: UnlistenFn | null = null;

    const setup = async () => {
      const fn = await listen<TranscriptionStatusPayload>(
        EVENT_TRANSCRIPTION_STATUS,
        (event) => {
          const payload = event.payload;
          if (payload.active || !payload.autoStopReason) {
            return;
          }
          if (
            payload.meetingId &&
            lastAutoStoppedMeetingIdRef.current === payload.meetingId
          ) {
            return;
          }
          if (payload.meetingId) {
            lastAutoStoppedMeetingIdRef.current = payload.meetingId;
          }
          const reason = payload.autoStopReason;
          setListening(false);
          setStarting(false);

          void (async () => {
            const { meetingId, skipAutoSummary } =
              await finalizeAutoStoppedMeeting(payload.meetingId);
            if (cancelled) return;
            await queryClient.invalidateQueries({ queryKey: meetingKeys.all });
            if (cancelled) return;
            setArrivedMeetingId(meetingId);
            setSkipAutoSummaryNotice(skipAutoSummary);
            setAutoStopNotice(autoStopNoticeMessage(reason));
            navigate("meetings");
          })();
        },
      );
      if (cancelled) {
        fn();
        return;
      }
      unlisten = fn;
    };

    void setup();

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [navigate, queryClient]);

  const startMeeting = useCallback(() => {
    setAutoStopNotice(null);
    navigate("transcribe");
    if (listening || starting) return;
    startMeetingRef.current?.();
  }, [listening, starting, navigate]);

  return (
    <AppLayout
      currentPage={page}
      onNavigate={navigate}
      listening={listening}
      loading={starting}
      // Start comes back on the wizard's last step once the speech model is ready.
      startDisabled={wizardActive && (wizardStep !== "ready" || !speechModel.ready)}
      onStartMeeting={() => {
        if (wizardActive) finishWizard();
        startMeeting();
      }}
      onStopMeeting={() => {
        stopMeetingRef.current?.();
      }}
    >
      {page === "home" && wizardLaunch !== null ? (
        wizardActive ? (
          <SetupWizard
            step={wizardStep}
            onStepChange={setWizardStep}
            modelUpgradeOnly={modelUpgradeOnly}
            onStartMeeting={() => {
              finishWizard();
              startMeeting();
            }}
            onExit={wizardReopened || modelUpgradeOnly ? finishWizard : undefined}
          />
        ) : (
          <HomePage
            onStartMeeting={startMeeting}
            meetingInProgress={listening || starting}
            onOpenSetup={openSetupSummary}
          />
        )
      ) : null}
      <Activity mode={page === "transcribe" ? "visible" : "hidden"}>
        <TranscribePage
          startMeetingRef={startMeetingRef}
          stopMeetingRef={stopMeetingRef}
          followUpSeedRef={followUpSeedRef}
          onLiveSessionChange={handleLiveSessionChange}
          onMeetingFinished={({ meetingId, skipAutoSummary }) => {
            setListening(false);
            setStarting(false);
            setArrivedMeetingId(meetingId);
            setSkipAutoSummaryNotice(skipAutoSummary);
            setAutoStopNotice(null);
            navigate("meetings");
          }}
        />
      </Activity>
      {page === "meetings" ? (
        <MeetingsPage
          arrivedMeetingId={arrivedMeetingId}
          skipAutoSummaryNotice={skipAutoSummaryNotice}
          autoStopNotice={autoStopNotice}
          meetingInProgress={listening || starting}
          onDismissSkipAutoSummaryNotice={() => setSkipAutoSummaryNotice(false)}
          onDismissAutoStopNotice={() => setAutoStopNotice(null)}
          onFollowUpMeeting={(seed) => {
            followUpSeedRef.current = seed;
            trackEvent("feature_used", { feature: "follow_up_meeting" });
            startMeeting();
          }}
        />
      ) : null}
      {page === "settings" ? (
        <SettingsPage onBack={() => navigate(lastMainPageRef.current)} />
      ) : null}
      <UpdateProvider meetingActive={listening || starting} />
    </AppLayout>
  );
}

export default App;
