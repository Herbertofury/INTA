/* v86 scheduler, extracted from its BSD-2-Clause runtime for same-origin CSP.
 * See LICENSE-v86.txt and NOTICES.txt. No guest data is sent outside this worker.
 */
let timer;
self.onmessage = ({data}) => {
  clearTimeout(timer);
  if (data.t < 1) self.postMessage(data.tick);
  else timer = setTimeout(() => self.postMessage(data.tick), data.t);
};
