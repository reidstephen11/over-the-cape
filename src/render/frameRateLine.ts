/** How often the line changes (s): each change redraws the dash card. */
const EVERY = 1;

/**
 * The headset's frame rate as a line of words for the dash card (v2.53): frames a second, the
 * slowest frame in that second, and the game's own code per frame. With the code's time well
 * under the frame's, the graphics chip is what limits the rate; with the two close, the code is.
 */
export class FrameRateLine {
  private frames = 0;
  private time = 0;
  private slowest = 0;
  private line = '';

  /** Call once a frame with its length (s) and the code's time in it (ms). */
  update(frameDt: number, codeMs: number): string {
    this.frames++;
    this.time += frameDt;
    this.slowest = Math.max(this.slowest, frameDt);
    if (this.time < EVERY) return this.line;
    this.line = `${Math.round(this.frames / this.time)} fps · slowest ${Math.round(this.slowest * 1000)} ms · code ${Math.round(codeMs)} ms`;
    this.frames = 0;
    this.time = 0;
    this.slowest = 0;
    return this.line;
  }
}
