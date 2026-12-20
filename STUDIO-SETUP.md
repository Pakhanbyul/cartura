# AI 스튜디오 — 추가 비용 0원 자율 협업 시스템 (MVP)

디렉터(나) + GPT(Codex, 기획·검수) + Claude(Claude Code, 개발)가 **GitHub 저장소를 공동 기억이자 메신저로 삼아** 내 PC가 꺼져 있어도 클라우드에서 협업하는 구조입니다.
API 키를 쓰지 않으며, 기존 ChatGPT·Claude 구독과 GitHub 무료 기능만 사용합니다.

```
ai-studio/
├─ project-template/   ← 카르투라 저장소에 그대로 올릴 파일 (규칙·공동 기억·자동화·게임 골격)
├─ dashboard/          ← 휴대폰·PC용 대시보드 (GitHub Pages에 올리는 정적 웹앱)
└─ test/               ← 가짜 GitHub로 대시보드를 검증한 테스트 (배포 불필요)
```

---

## 1. 무료로 가능한 것과 불가능한 것 (공식 방식만 기준, 2026-12 확인)

| 항목 | 가능 여부 | 근거·설명 |
|---|---|---|
| Claude가 PC 없이 클라우드에서 자동 작업 | ✅ 가능 | Claude Code **클라우드 예약 작업**(구 routines)이 GitHub 이벤트로 시작됨. Pro 이상 포함. **구독 사용량에서 차감**(별도 과금 없음) |
| GPT가 PC 없이 클라우드에서 자동 작업 | ✅ 부분 가능 | GitHub PR 댓글에 `@codex …`를 쓰면 **Codex 클라우드 작업**이 시작됨. Plus 이상 포함, 구독 사용량에서 차감 |
| GPT 일반 채팅(ChatGPT)을 자동으로 부르기 | ❌ 불가 | 구독용 자동 호출 경로가 없음. Codex만 공식 자동 트리거가 있음 |
| Codex GitHub Action(`openai/codex-action`) | ❌ 사용 안 함 | **OpenAI API 키 필수** → API 요금 발생 |
| Claude Code GitHub Action + 구독 토큰 | ⚠️ 예비용 | 공식 지원되지만 구독 본 사용량이 아니라 **월 Agent SDK 크레딧**(Pro 약 $20)에서 차감. 이 MVP는 쓰지 않음 |
| 구독 로그인 토큰을 다른 도구에 넣어 쓰기 | ❌ 금지 | Anthropic 약관상 비공식 도구에서 구독 인증 사용 금지. 이 시스템은 쓰지 않음 |
| GitHub Actions(중계·검사·테스트) | ✅ 무료 | 공개 저장소 무료·무제한, 비공개는 Free 플랜 포함 사용량(월 약 2,000분) 안에서 무료 |
| 대시보드 호스팅 | ✅ 무료 | GitHub Pages (Free 플랜은 **공개 저장소**만 가능 → 대시보드 저장소만 공개, 게임 저장소는 비공개 가능) |
| GPT 이미지 생성 자동화 | ❌ 0원 불가 | 이미지 API는 구독과 별도 과금. 이미지는 ChatGPT 앱에서 수동 생성 후 `assets/`에 올리는 방식 |
| 구독 사용량을 외부에서 실시간 조회 | ❌ 불가 | 공식 API 없음. 대신 "정체 감지"로 소진을 추정하고 링크로 확인 |

**결론: 완전 자동화는 “조건부 가능”, 현실적으로는 반자동.** 작업 지시 1번으로 기획 → 협의 → 구현 → 테스트 → 검수 → 승인 요청까지 자동으로 이어지도록 만들었고, 막히는 지점(한도 도달·반복·승인 필수)에서만 디렉터에게 돌아옵니다.

### 첫 실행에서 반드시 확인할 2가지 (공식 문서에 명시되지 않음)

1. **Claude가 쓴 `@codex` 댓글이 Codex를 깨우는가** — Claude 예약 작업의 댓글은 *내 GitHub 계정 이름으로* 게시된다고 문서에 나와 있고, Codex는 ChatGPT와 연결된 계정의 `@codex` 댓글에 반응합니다. 이론상 동작하지만 실제로 확인이 필요합니다. 안 되면 대시보드에서 **“GPT에게 보내기” 버튼 1번**으로 대신합니다(반자동).
2. **자동화(GitHub Actions)가 붙인 `turn:claude` 라벨이 Claude 예약 작업을 깨우는가** — 안 되면 예비 방식으로 Claude 예약 작업을 **1~2시간 간격 일정 실행**으로 바꿉니다(`studio/prompts/routine-prompt-schedule.txt`). 할 일이 없으면 즉시 종료하도록 되어 있어 사용량 낭비가 적습니다.

---

## 2. 전체 구조

```
 [휴대폰/PC 대시보드 (GitHub Pages)]  ── 내 토큰으로 GitHub API 호출 (서버 없음)
                │ 작업 지시·승인·개입·일시정지
                ▼
 ┌──────────── GitHub 저장소 (공동 기억 + 메신저) ────────────┐
 │ docs/memory: 확정 기획·결정·피드백·문제  │ docs/specs: 기획안 │
 │ docs/tasks: 지시서 │ docs/reports: 보고서 │ src·tests: 코드   │
 │ 작업 1건 = 브랜치 studio/task-N + PR 1개 (대화는 PR 댓글)     │
 │ 라벨: turn:gpt / turn:claude / 승인대기 / 판단필요 / 보류     │
 └──────┬──────────────────────┬──────────────────────┬─────────┘
        │ @codex 댓글           │ turn:claude 라벨      │ PR·댓글 이벤트
        ▼                       ▼                      ▼
  Codex 클라우드(GPT)     Claude Code 클라우드     GitHub Actions (무료)
  기획안 작성·검수 리뷰   검토·구현·테스트·보고서   studio-relay: 차례 넘김·한도·반복 감지
                                                  studio-guard: 승인 필수 변경 감지·병합 관문
                                                  studio-watchdog: 정체(사용량 소진) 감지
                                                  ci: npm test
```

**자동 흐름 (예: “카르투라의 카드 소환 시스템을 제작해 줘”)**

1. 대시보드에서 작업 생성 → 지시 이슈, 브랜치 `studio/task-N`, 지시서, PR이 만들어지고 `@codex 기획 요청` 댓글이 내 이름으로 게시됨
2. GPT(Codex)가 `docs/specs/task-N.md` 작성 후 댓글 → **relay**가 `turn:claude` 부여
3. Claude(예약 작업)가 기획안 검토 → 문제 있으면 `@codex 수정 요청` (협의 반복, 최대 5회)
4. 합의되면 Claude가 구현·테스트(`npm test`)·보고서 작성 → `@codex review` 검수 요청
5. GPT가 기획 의도 대비 검수 → 지적 있으면 Claude가 수정
6. 통과하면 Claude가 최종 보고서 정리 후 **승인 요청** → 대시보드 “승인 대기”에 표시
7. 디렉터가 **✅ 승인·메인 반영**을 누르면 병합 (승인 없이는 `studio/guard` 검사가 막음)

---

## 3. 안전장치 (비용·무한 반복·권한)

| 요구사항 | 구현 |
|---|---|
| 하루 최대 비용 3,000원 | 0원 운영이라 **하루 최대 AI 인계 횟수(기본 30회)**로 대체. 넘으면 자동 보류 |
| 업무당 최대 협의 5회 | `maxRounds=5`, 넘으면 “판단 필요”로 정지 (대시보드에서 변경) |
| 반복 대화 감지 | GPT 의견이 이전 의견과 85% 이상 같으면 정지 (민감도 조절 가능) |
| 실패 재시도 제한 | Claude 절차서에 테스트 수정 최대 3회, 이후 디렉터에게 넘김 |
| 사용량 소진 시 자동 중단 | 구독 한도에 닿으면 각 서비스가 실행을 거부(추가 과금 설정을 꺼 두면 결제 없음). 6시간 진행 없으면 “정체” 표시 |
| 결제 차단 | Claude 추가 사용량 OFF, Codex 자동 충전 OFF·크레딧 0, GitHub 예산 $0 (사용자 설정 필요, 대시보드 사용량 탭 점검표) |
| 메인 브랜치 보호 | `studio/guard` 상태가 `director-approved` 라벨이 있어야만 통과 + 규칙으로 필수 지정 |
| 승인 필수 변경 감지 | 파일 삭제, 확정 기획·규칙·워크플로 수정, 25개 초과 파일 변경 → 자동 정지 |
| 확정 기획 보호 | `docs/memory/confirmed.md`는 AI 수정 금지 + 수정 시 자동 정지 |
| API 키 보안 | 저장할 API 키가 없음. 대시보드 토큰은 각 기기 브라우저에만 저장 |
| 코드 실행 격리 | 코드는 Anthropic·OpenAI 클라우드 샌드박스와 GitHub 러너에서만 실행. 자동화 스크립트는 PR 코드를 실행하지 않음 |

**솔직한 한계:** Claude 예약 작업은 *내 GitHub 계정 권한*으로 움직입니다. 그래서 GitHub 입장에서는 “Claude의 행동”과 “나의 행동”을 구분할 수 없고, 규칙상 금지한 병합·라벨 추가를 기술적으로 100% 막지는 못합니다. 규칙 문서 + 자동 검사 + 모든 기록이 남는 구조 + 되돌리기(Revert)로 위험을 낮춘 설계입니다.

---

## 4. 비용

| 항목 | 초기 비용 | 월 유지 비용 | 무료 범위·주의 |
|---|---|---|---|
| ChatGPT Plus 이상 (Codex) | 0원 (기존 구독) | 0원 추가 | 구독 사용량 한도 안에서만. 자동 충전 OFF 필수 |
| Claude Pro 이상 (Claude Code) | 0원 (기존 구독) | 0원 추가 | 구독 사용량 한도 안에서만. 추가 사용량 OFF 필수. 예약 작업은 연구 미리보기 기능이라 바뀔 수 있음 |
| GitHub Free | 0원 | 0원 | 비공개 저장소 Actions 월 약 2,000분 포함. 이 시스템은 작업 1건당 대략 10~25분 사용 예상 |
| GitHub Pages | 0원 | 0원 | 대시보드 저장소는 공개여야 함 (토큰·비밀 정보는 들어 있지 않음) |
| **합계** | **0원** | **0원 추가** | 사용량 한도에 닿으면 멈추고 다음 초기화까지 대기 |

**처리량 현실:** Pro·Plus 구독 한도에서는 하루에 큰 작업 몇 건 정도가 현실적입니다. 더 많이 돌리려면 상위 구독이 필요하며, 이는 “추가 비용”이므로 디렉터 결정 사항입니다.

---

## 5. 내가 직접 해야 하는 설정 (약 40분, 한 번만)

### A. GitHub
1. 비공개 저장소 `cartura` 생성 → `project-template/` 안의 **모든 파일**(숨김 폴더 `.github` 포함)을 올림.
2. 공개 저장소 `ai-studio-dashboard` 생성 → `dashboard/` 안의 파일을 올림 → Settings › Pages › Branch `main` / `(root)` 저장. 주소: `https://<내아이디>.github.io/ai-studio-dashboard/`
3. `cartura` › Settings › Rules › Rulesets › New branch ruleset: 대상 `main`, **Bypass 목록 비움**, 켜기: *Restrict deletions*, *Block force pushes*, *Require a pull request before merging*(승인 0명), *Require status checks to pass* → `studio/guard` 추가.
4. `cartura` › Settings › Actions › General › Workflow permissions: **Read and write** 선택.
5. 개인 Settings › Developer settings › Fine-grained tokens › 새 토큰: 저장소 `cartura`만, 권한 **Contents·Issues·Pull requests: Read and write**, **Actions: Read and write**, **Commit statuses: Read**, 만료 90일.
6. Billing › Budgets: Actions 예산 **$0, 초과 시 중지** (결제 수단이 없으면 자동으로 과금 불가).

### B. ChatGPT / Codex
1. chatgpt.com/codex 접속 → GitHub 연결 → `cartura` 저장소로 **환경(Environment)** 생성 (Node 22 사용 가능하게).
2. Codex 설정 › Code review: 저장소 켜기, **자동 리뷰는 끔** (Claude가 필요할 때 요청 — 사용량 절약).
3. Codex 설정 › 사용량: **Auto top-up 끄기**, 크레딧 구매하지 않기.

### C. Claude
1. claude.ai/code 에서 GitHub 연결, Claude GitHub App을 `cartura`에 설치.
2. claude.ai/settings/usage: **추가 사용량(usage credits) 끄기**.
3. claude.ai/code/routines › New: 이름 “카르투라 개발 차례”, 저장소 `cartura`, 프롬프트에 `studio/prompts/routine-prompt.txt` 내용 붙여넣기, 트리거 **GitHub event › Pull request › labeled**, 필터 **Labels 포함 `turn:claude`**, 커넥터는 모두 제거.

### D. 대시보드
1. 휴대폰·PC 각각에서 대시보드 주소 접속 → 설정 → 토큰과 `내아이디/cartura` 입력 → 저장.
2. **프로젝트 초기화·점검** → 라벨과 제어판 이슈가 만들어지고 파일 점검 결과가 ✅로 나오는지 확인.
3. 휴대폰 브라우저의 “홈 화면에 추가”로 앱처럼 사용.

### E. 첫 시험 (작은 작업으로)
1. 새 작업: “`src/core/rng.js`에 카드 뽑기 10연차 함수 추가”, 시작 단계 *GPT 기획부터*.
2. 확인 순서: Codex가 👀 반응·기획안 커밋 → PR에 `turn:claude` 생김 → claude.ai/code에 실행 기록 생김 → Claude 댓글 후 Codex 리뷰 → “승인 대기”.
3. Codex 댓글 작성자 이름을 확인해 대시보드 설정 › **GPT 계정명**과 같은지 맞춥니다 (기본값 `chatgpt-codex-connector[bot]`).
4. 1장 “첫 실행 확인 2가지”에서 막히면 해당 예비 방식으로 전환합니다.

---

## 6. 단계별 로드맵

| 단계 | 내용 | 상태 |
|---|---|---|
| 1. MVP | 작업 생성, GPT↔Claude 자동 인계, 한도·반복·정체 감지, 승인 관문, 공동 기억, 대시보드 | ✅ 이번 구현 |
| 2. 안정화 | 첫 시험 결과로 트리거 방식 확정, 프롬프트 다듬기, 카르투라 기존 기획서를 `docs/memory/confirmed.md`로 이전 | 다음 |
| 3. 기존 HTML 디자인 통합 | 기존 HTML 협업 프로그램 파일을 주면 대시보드에 디자인·기능 이식 | 파일 필요 |
| 4. 게임 엔진 확정 | 엔진 결정 후 테스트 방식 확장 (Unity는 GitHub 러너 테스트가 무겁고 라이선스 설정 필요) | 결정 필요 |
| 5. 다중 프로젝트 | 저장소를 추가하면 그대로 다른 게임 운영 (대시보드는 이미 다중 프로젝트 지원) | 바로 가능 |
| 6. 아트 | 이미지 작업은 수동 업로드 흐름 정리 (자동화는 유료 API 필요) | 선택 |

---

## 7. 테스트 방법 (이미 실행한 검증)

- `project-template`에서 `npm test` → 자동화 스크립트 15개 + 게임 골격 3개 테스트 (정상 인계, 한도 5회 정지, 반복 감지, 일시정지 보류, 일일 한도, 승인 관문, 정체 감지 포함)
- `test/`: 가짜 GitHub API와 실제 크롬으로 대시보드 전 과정 검증 (초기화 → 작업 생성 → GPT 기획 → 디렉터 개입 → Claude 완료 → 승인·병합 → 공동 기억 기록 → 일시정지·종료·재개, 모바일 화면, 악성 스크립트 차단)
- 실제 GitHub·Codex·Claude 연동은 이 환경에서 접속할 수 없어 **5-E 첫 시험**으로 확인해야 합니다.

---

## 8. 파일 설명

| 파일 | 역할 |
|---|---|
| `studio/RULES.md` | 두 AI 공통 규칙 (역할, 흐름, 승인 필수·금지 사항, 댓글 표식) |
| `AGENTS.md` | GPT(Codex) 지침 + 검수 규칙 |
| `CLAUDE.md`, `studio/prompts/claude-turn.md` | Claude 지침과 차례별 처리 절차 |
| `studio/prompts/routine-prompt*.txt` | Claude 예약 작업에 붙여넣을 프롬프트 (이벤트용·예비 일정용) |
| `docs/memory/*` | 공동 기억: 확정 기획, 결정, 디렉터 피드백, 문제 목록 |
| `.github/scripts/studio.mjs` | 자동화 본체 (외부 패키지 없음) |
| `.github/workflows/*` | relay(차례 넘김), guard(승인 관문), watchdog(정체 감지), ci(테스트) |
| `dashboard/*` | 대시보드 (현황 보드, AI 대화창, 새 작업, 문서, 변경 내역, 보고서, 사용량, 설정, 시작·정지·종료) |
