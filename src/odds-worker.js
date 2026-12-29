// Runs the odds in the background on the device, so the screen stays responsive. Nothing leaves the device.
import { runJob } from './odds.js';
self.onmessage = (e) => {
  const { id, job, L, today, dob, args } = e.data;
  try { self.postMessage({ id, result: runJob(job, L, today, dob, args) }); }
  catch (err) { self.postMessage({ id, error: String(err?.message || err) }); }
};
