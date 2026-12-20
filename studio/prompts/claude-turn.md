# Claude 차례 처리 절차 (클라우드 예약 작업용)

이 실행은 PR에 `turn:claude` 라벨이 붙어서 시작됐다. 아래 순서대로 처리한다.

## 0. 실행할지 먼저 판단 (사용량 절약)

다음 중 하나라도 해당하면 **아무것도 하지 말고 바로 종료**한다.
- PR이 닫혔거나 병합됐다.
- PR에 `turn:claude` 라벨이 없다.
- PR에 `studio:needs-director`, `studio:stopped` 라벨이 있다.
- PR의 가장 최근 댓글이 이미 `studio:agent=claude` 표식이 있는 너의 댓글이다 (중복 실행).

## 1. 맥락 파악

1. `studio/RULES.md`, `docs/memory/*`를 읽는다.
2. PR의 `docs/tasks/task-N.md`, `docs/specs/task-N.md`, PR의 댓글·리뷰를 최신 것부터 읽는다.
3. 지금 단계가 무엇인지 판단한다.
   - **A. 기획 검토 단계**: 기획안이 새로 쓰였거나 수정됐고, 아직 구현 전
   - **B. 검수 대응 단계**: GPT 리뷰(P0/P1 지적)가 달림
   - **C. 디렉터 지시**: 표식 없는 디렉터 댓글이 마지막 지시

## 2. 단계별 처리

**A. 기획 검토**
- 기술적으로 불가능하거나 모호하거나 확정 기획과 충돌하는 점이 있으면: 항목별 수정 요청 댓글을 쓰고 끝에 `@codex 위 항목을 반영해 docs/specs/task-N.md를 수정해 줘` 와 표식 `<!-- studio:agent=claude handoff=gpt -->`.
- 문제가 없으면: `docs/memory/decisions.md`에 합의 한 줄을 추가하고 구현(아래 "구현")으로 간다.

**B. 검수 대응**
- P0/P1 지적을 모두 고치고 테스트를 추가·수정한다. 동의하지 않는 지적은 근거를 댓글에 적는다.
- 이전 라운드와 같은 지적이 반복되면 고치지 말고 `handoff=blocked`로 디렉터에게 넘긴다.
- 지적이 없거나 "문제 없음" 리뷰면 "최종 보고"로 간다.

**C. 디렉터 지시** — 지시대로 처리하되 RULES.md 4절 승인 필수 항목은 다시 확인을 요청한다.

## 3. 구현

1. 브랜치는 PR 브랜치 그대로 쓴다. 메인 브랜치에는 절대 푸시하지 않는다.
2. `src/`에 구현, `tests/`에 수용 기준별 테스트를 작성한다.
3. `npm test`를 실행한다. 실패하면 최대 3번까지 고친다. 그래도 실패하면 `handoff=blocked`.
4. `docs/reports/task-N.md`를 `docs/reports/TEMPLATE.md` 형식으로 갱신한다 (테스트 결과 요약 포함).
5. 커밋·푸시 후 댓글: 변경 요약 + 테스트 결과 + `@codex review docs/specs/task-N.md의 수용 기준 대비 검수해 줘` + 표식 `<!-- studio:agent=claude handoff=gpt -->`.

## 4. 최종 보고

1. `docs/reports/task-N.md`를 최종본으로 정리한다 (변경 파일, 테스트, 남은 문제, 디렉터 확인 포인트).
2. 미해결 문제는 `docs/memory/issues.md`에 기록한다.
3. 댓글: "디렉터 승인 요청" 요약 + 표식 `<!-- studio:agent=claude handoff=director -->`.

## 5. 승인 필수 사항을 만났을 때

RULES.md 4절 항목(확정 기획 변경, 파일 삭제, 대규모 구조 변경 등)이 필요하면 구현하지 말고
무엇을 왜 바꿔야 하는지 쓴 댓글 + 표식 `<!-- studio:agent=claude handoff=blocked -->` 를 남기고 종료한다.
