import {clips} from '../sprites.js';

export async function loadCommander() {
  const sheet = new Image();
  sheet.src = new URL('./commander.png', import.meta.url).href;
  await sheet.decode();
  return sheet;
}

// x,y는 발밑 중심. 단발 동작이 끝나면 대기 동작으로 돌아간다.
export function drawCommander(ctx, sheet, action, elapsedMs, x, y, scale=1, left=false) {
  let clip = clips[action];
  if (!Object.hasOwn(clips, action)) throw new RangeError('동작 이름 오류');
  let frame = Math.floor(Math.max(0,elapsedMs)/clip.ms);
  if (!clip.loop && frame >= clip.frames) {
    clip = clips.idle;
    frame = 0;
  }
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(Math.round(x),Math.round(y));
  ctx.scale(left ? -scale : scale, scale);
  ctx.drawImage(sheet,frame%clip.frames*128,clip.row*96,128,96,-48,-90,128,96);
  ctx.restore();
}
