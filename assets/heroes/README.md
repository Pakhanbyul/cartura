# 전장용 도트 영웅

![네 영웅 동작](preview.gif)

실행 시 heroes.png와 sprites.js만 필요하다. 저장소 루트에서 `python3 -m http.server 8000 --bind 127.0.0.1` 실행 후 /assets/heroes/ 에서 동작 선택, 멈춤, 좌우 반전을 시험한다.

루트 HTML의 모듈 예시

```js
import {loadHeroes, drawHero, heroes} from './assets/heroes/sprites.js';
const sheet = await loadHeroes(); // 한 번만 로드
function renderUnit(ctx, unit, battleMs) {
  const hero = heroes['ABCD'.indexOf(unit.card)];
  drawHero(ctx, sheet, hero, unit.action, battleMs - unit.actionStartMs,
           unit.x, unit.y, 2, unit.facingLeft);
}
```

- 시험 배정은 A 기사(knight), B 사제(priest), C 궁수(archer), D 도적(rogue). 512×768 투명 시트에서 각 직업이 네 행씩 차지한다. 셀 64×48, 발 기준점 (26,43).
- 행 순서대로 idle 8×150ms, walk 8×100ms는 반복한다. attack 8×80ms, hit 4×80ms는 종료 후 대기한다. 피격 행의 뒤 네 칸은 반복본이다.
- 행동 시작마다 actionStartMs를 갱신한다. 공격 320ms에 검격·빛·화살·단검 효과가 나온다. 시각 효과만 담당하며 피해와 회복은 전투 로직에서 결정한다.
- 7초 구간 종료 후와 백그라운드 정지 시 누적 전투 시간을 고정한다. 승리 후에는 이동 경과 시간과 좌표를 따로 전달해 문까지 walk를 재생한다. 매 화면을 그리기 전 캔버스를 지운다.

[지휘자 도트 시안과 애니메이션 연결 방법](commander/README.md)
