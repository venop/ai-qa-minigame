// UserPromptSubmit 훅: 사용자가 메시지를 보낼 때마다 한국어 작성 규칙을 컨텍스트로 넣는다.
// 6단계에서 답변이 세 번 영어로 바뀐 뒤 추가함 (docs/retro-log.md).
const text = '모든 답변, 진행 안내, 기록 파일은 한국어로 작성한다. 코드·명령어·에러 코드·파일 이름은 그대로 둔다.';
process.stdout.write(JSON.stringify({
  hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: text },
}));
