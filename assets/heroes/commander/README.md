# 카르투라 지휘자 시안

![지휘자의 대기, 걷기, 카드 투척과 피격](preview.gif)

챙 넓은 모자의 주황 깃털과 청록 망토로 아군 사이에서 지휘자를 찾을 수 있게 했다. 모자와 카드에 같은 금빛 마름모를 새겼다. 기본 공격 때 카드를 던지는 연출은 카드 보관함과 무관하다.

## 전투 화면에 연결하기

[투명 시트](commander.png)는 한 칸이 128×96px이고 발밑 기준점은 (48, 90)이다. 기존 영웅과 같은 화면에서 지휘자의 표시 배율을 따로 조절한다. [확대 정지화](idle.png)와 GIF 배경은 미리보기용이다.

```js
import {loadCommander, drawCommander} from './assets/heroes/commander/sprites.js';
const sheet = await loadCommander();
// 매 프레임 동작 시작 후 경과 시간과 발밑 좌표를 넘긴다.
drawCommander(ctx, sheet, 'attack', elapsedMs, x, y, 1, false);
```

|행|동작|프레임|프레임당 시간|
|---|---|---|---|
|1|idle|8|150ms|
|2|walk|8|100ms|
|3|attack|8|80ms|
|4|hit|앞 4칸|80ms|

대기와 걷기는 반복한다. 공격 시작 320ms 뒤 카드가 손을 떠난다. 공격과 피격이 끝나면 대기 첫 자세로 돌아간다. 마지막 인수를 true로 주면 왼쪽을 본다. 피해 판정과 고유 능력은 렌더러에서 처리하지 않는다.

저장소 루트에서 `python3 -m http.server 8000`을 실행하고 [동작 확인 화면](http://localhost:8000/assets/heroes/commander/)에서 동작별 재생, 멈춤, 방향 전환을 확인할 수 있다.
