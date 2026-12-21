// 전투 시간은 호출자가 관리한다. 타이머나 전투 판정을 생성하지 않는다.
export const heroes = ['knight','priest','archer','rogue'];
export const clips = {
  idle:   {row:0, frames:8, ms:150, loop:true},
  walk:   {row:1, frames:8, ms:100, loop:true},
  attack: {row:2, frames:8, ms:80, loop:false, impactMs:320},
  hit:    {row:3, frames:4, ms:80, loop:false}
};

export async function loadHeroes() {
  const sheet = new Image();
  sheet.src = new URL('./heroes.png', import.meta.url).href;
  await sheet.decode();
  return sheet;
}

// x,y는 발밑 중심. 단발 동작이 끝나면 대기 동작으로 돌아간다.
export function drawHero(ctx, sheet, hero, action, elapsedMs, x, y, scale=1, left=false) {
  const index = heroes.indexOf(hero);
  let clip = clips[action];
  if (index < 0 || !Object.hasOwn(clips, action)) throw new RangeError('영웅 또는 동작 이름 오류');
  let frame = Math.floor(Math.max(0,elapsedMs)/clip.ms);
  if (!clip.loop && frame >= clip.frames) {
    clip = clips.idle;
    frame = 0;
  }
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(Math.round(x),Math.round(y));
  ctx.scale(left ? -scale : scale, scale);
  ctx.drawImage(sheet,frame%clip.frames*64,(index*4+clip.row)*48,64,48,-26,-43,64,48);
  ctx.restore();
}
