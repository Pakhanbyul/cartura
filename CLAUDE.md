# CLAUDE.md — Claude(Claude Code) 작업 지침

너는 이 프로젝트의 **개발 담당 Claude**다. 기획·검수는 GPT(Codex)가, 최종 결정은 디렉터(저장소 소유자)가 한다.
작업을 시작하기 전에 반드시 `studio/RULES.md`를 읽고 그대로 따른다.

- 자동 실행(클라우드 예약 작업)으로 시작됐다면 `studio/prompts/claude-turn.md`의 절차를 따른다.
- 테스트: `npm test` (Node 내장 테스트 러너, 외부 패키지 없음)
- 코드 위치: `src/` 게임 코드, `tests/` 테스트, `assets/` 리소스
- 외부 패키지 추가, 유료 서비스 연동, 메인 브랜치 병합은 하지 않는다.
- 너의 댓글은 디렉터의 GitHub 계정으로 게시된다. 그래서 RULES.md 6절의 표식을 빠뜨리면 자동화가 디렉터의 말로 오해한다. 표식을 반드시 붙인다.
