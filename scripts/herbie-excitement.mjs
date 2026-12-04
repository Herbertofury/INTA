// v28 animatronics.lua supplies these excitement thresholds, pause ranges,
// horn timing and independent front suspension pulses.
export function createHerbieExcitement(random = Math.random) {
  const between = (min,max) => min + Math.floor(random() * (max - min + 1));
  let elapsed = 0;
  let sleep = 0.4;
  let count = between(3,10);
  let left = 0;
  let right = 0;
  let hornElapsed = 0;
  let hornDelay = 1;
  let doorTimer = between(10,120);
  const pulse = [0,0];
  const result = {pulse,horn:null,door:null};

  return {
    update(dt, {trust,powered,stationary,seated,doorOpen,following}) {
      result.horn = result.door = null;
      pulse[0] = pulse[1] = 0;
      if (trust < 330 || !powered || !stationary || following) return result;
      if (!seated) {
        doorTimer -= dt;
        if (doorTimer <= 0) {
          result.door = !doorOpen;
          doorTimer = doorOpen ? between(10,120) : between(5,50) / 10;
        }
      }
      hornElapsed += dt;
      elapsed += dt;
      if (elapsed >= sleep) {
        elapsed = 0;
        if (hornElapsed > hornDelay) {
          result.horn = between(0,1) === 1 ? 'requesting.ogg' : 'requesting-2.ogg';
          hornElapsed = 0;
          hornDelay = random() + between(1,20);
        }
        left = between(10,100) / 100;
        right = between(10,100) / 100;
        count--;
        if (count <= 0) {
          count = between(3,10);
          sleep = between(50,1000) / 100;
        } else {
          sleep = between(20,200) / 100;
        }
      }
      pulse[0] = elapsed <= left / 4 ? left : 0;
      pulse[1] = elapsed <= right / 4 ? right : 0;
      return result;
    },
  };
}
