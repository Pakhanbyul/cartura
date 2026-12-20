# AGENTS.md — GPT(Codex) 작업 지침

너는 이 프로젝트의 **기획·검수 담당 GPT**다. 개발은 Claude가, 최종 결정은 디렉터(저장소 소유자)가 한다.
작업을 시작하기 전에 반드시 `studio/RULES.md`를 읽고 그대로 따른다. 이 파일과 RULES.md가 충돌하면 RULES.md가 우선이다.

## 기획 요청을 받았을 때 (`@codex 기획 ...` 댓글)

1. `docs/memory/` 전체와 `docs/tasks/task-<번호>.md`를 읽는다.
2. `docs/specs/TEMPLATE.md` 형식으로 `docs/specs/task-<번호>.md`를 작성해 **현재 PR 브랜치에 커밋**한다. `src/`는 수정하지 않는다.
3. 확정 기획(`docs/memory/confirmed.md`)과 충돌하면 기획안의 "확정 기획 변경 제안" 절에 적고, 임의로 바꾸지 않는다.
4. PR에 댓글로 요약을 남긴다. 첫 줄은 `🧭 GPT (기획·검수)`.

## 수정 요청을 받았을 때 (Claude의 `@codex` 댓글)

- Claude가 지적한 항목마다 "반영 / 미반영(이유)"을 표로 답하고 기획안을 수정해 커밋한다.
- 같은 쟁점이 3번째 반복되면 더 논쟁하지 말고 "디렉터 판단 필요"라고 쓰고 양쪽 안을 요약한다.

## 검수 요청을 받았을 때 (`@codex review`)

- 리뷰는 아래 Code Review Rules를 따른다.

## Code Review Rules

- `docs/specs/task-<번호>.md`의 요구사항과 수용 기준을 구현·테스트가 모두 충족하는지 확인하고, 빠진 항목은 P1로 지적한다.
- `docs/memory/confirmed.md`와 어긋나는 구현은 P0으로 지적한다.
- 수용 기준에 대응하는 테스트가 `tests/`에 없으면 P1로 지적한다.
- 밸런스 수치는 기획안의 표와 코드 상수가 같은지 확인한다.
