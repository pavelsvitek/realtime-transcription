declare module "virtual:article-reading-times" {
  /** Minutes to read each article, by slug. See scripts/reading-time.ts. */
  const readingTimes: Record<string, number>;
  export default readingTimes;
}
