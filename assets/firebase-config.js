/*
 * Firebase 웹 앱 설정 (상담 신청을 Firestore 로 받을 때 씁니다)
 *
 * - 여기 값은 비밀번호가 아닙니다. 웹 페이지에 그대로 노출되는 공개 설정값입니다.
 *   실제 접근 제어는 firebase/firestore.rules 가 담당합니다.
 * - 값을 찾는 곳: Firebase 콘솔 → 프로젝트 설정 → 내 앱 → 웹 앱 → SDK 설정 및 구성 → "구성" 을 선택하면
 *   apiKey, authDomain, projectId, appId 가 보입니다. 그 값을 아래 따옴표 안에 붙여 넣으세요.
 * - 네 값을 모두 비워 두면 Firebase 기능은 꺼진 상태로 남고, 사이트는 기존처럼 동작합니다.
 *   (firebase-inquiry.js 가 값이 없으면 아무 일도 하지 않습니다.)
 * - 이 파일은 일반 스크립트입니다. type="module" 을 붙이지 마세요.
 */
window.ECHO_FIREBASE = {
  apiKey: '',      // 예: 'AIza...' (콘솔의 apiKey 값)
  authDomain: '',  // 예: 'your-project-id.firebaseapp.com'
  projectId: '',   // 예: 'your-project-id'
  appId: ''        // 예: '1:123456789012:web:abcdef123456'
};
