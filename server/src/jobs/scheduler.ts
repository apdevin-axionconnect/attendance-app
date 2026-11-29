import { rollUpRecentDays } from './rollup.ts';

const ONE_HOUR_MS = 60 * 60 * 1000;

type Job = {
  name: string;
  run: () => Promise<unknown>;
};

/**
 * Background jobs the server runs by itself, once an hour.
 *
 * Each job is written so that running it twice does no harm, which means
 * a restart or an overlapping run can never corrupt anything.
 */
const HOURLY_JOBS: Job[] = [{ name: 'attendance roll-up', run: rollUpRecentDays }];

async function runJobs(): Promise<void> {
  for (const job of HOURLY_JOBS) {
    try {
      await job.run();
    } catch (error) {
      // One failing job must not stop the others or crash the server.
      console.error(`Job "${job.name}" failed:`, error);
    }
  }
}

/** Runs every job shortly after start-up, then once an hour. */
export function startScheduler(): void {
  void runJobs();
  setInterval(() => void runJobs(), ONE_HOUR_MS);
}

/** Lets other files add a job, such as the clock-out reminder in Exercise 8. */
export function addHourlyJob(job: Job): void {
  HOURLY_JOBS.push(job);
}
