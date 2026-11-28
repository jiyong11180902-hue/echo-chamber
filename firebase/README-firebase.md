# Firebase 상담 신청 연결 안내

GitHub Pages 같은 정적 호스팅에서도 상담 신청서를 받을 수 있도록 Cloud Firestore 를 씁니다. 서버는 필요 없습니다.

## 파일 설명

| 파일 | 역할 |
| --- | --- |
| `firebase/firestore.rules` | 신청 데이터 보안 규칙. 누구나 형식에 맞는 신청을 만들 수 있고, 관리자만 읽고 상태(`status`)를 바꿀 수 있습니다. |
| `firebase/firebase.json` | Firebase CLI 가 규칙 파일을 찾는 설정. Hosting 설정은 없습니다. |
| `assets/firebase-config.js` | Firebase 웹 앱 설정값. 네 값이 비어 있으면 Firebase 기능이 꺼집니다. |
| `assets/firebase-inquiry.js` | 폼 검증, Firestore 저장, 결과 메시지 표시를 담당합니다. |

## 페이지에 넣을 script 태그

상담 신청 폼 바로 뒤에 두 줄을 넣습니다. 순서를 지켜 주세요.

```html
<script src="/assets/firebase-config.js"></script>
<script type="module" src="/assets/firebase-inquiry.js"></script>
```

## 1. Firebase 프로젝트 준비

1. Firebase 콘솔에서 프로젝트를 만듭니다. 무료 Spark 요금제로 상담 신청 규모는 충분합니다.
2. Firestore Database 를 만듭니다(프로덕션 모드를 선택해도 됩니다. 규칙은 아래에서 직접 적용합니다).
3. 프로젝트 설정 → 내 앱 → 웹 앱을 추가하고, SDK 설정 및 구성 → "구성" 에서 값을 확인합니다.
4. `assets/firebase-config.js` 의 `apiKey`, `authDomain`, `projectId`, `appId` 를 채웁니다. 이 값은 비밀번호가 아닙니다.
5. 관리자 이메일 확인: `firebase/firestore.rules` 의 `ADMIN_EMAIL@example.com` 을 실제 관리자 Google 계정 이메일로 바꿉니다.
   Firebase 콘솔 → Authentication 에서 같은 계정으로 로그인 수단(예: Google)을 켜 두어야 합니다.

## 2. 규칙 배포

방법 A: 콘솔에서 붙여넣기
- Firebase 콘솔 → Firestore Database → 규칙 탭에 `firestore.rules` 내용을 붙여넣고 게시합니다.

방법 B: Firebase CLI
```bash
cd firebase
firebase deploy --only firestore:rules
```

## 3. 신청 내용 확인

- Firebase 콘솔 → Firestore Database → `inquiries` 컬렉션에서 신청을 봅니다.
- 새 신청은 `status` 가 `new` 로 저장됩니다. 처리 후 `contacted`, `done`, `spam` 중 하나로 바꿀 수 있습니다(관리자 계정으로 로그인한 경우에만 규칙상 허용됩니다).

## 4. 아직 남은 작업: render.js / build-static.js 연결

현재 정적 빌드(`opts.static`)는 상담 신청 폼 대신 안내 문구만 그립니다. Firebase 설정을 채운 뒤에는 다음을 바꿔야 합니다.

- `render.js`: 정적 모드에서도 폼 블록(`formBlock`)을 그리도록 조건을 바꿉니다. 폼 바로 뒤에 위 두 script 태그를 넣습니다. Firebase 설정이 비어 있으면 기존 안내 문구를 유지하는 방식을 권장합니다.
- `build-static.js`: 정적 빌드 결과에 두 script 태그가 포함되는지 확인합니다. `__FORMTOKEN__` 치환은 그대로 둡니다.
- 로컬 서버(`server.js`)의 Content-Security-Policy 는 `script-src 'self'` 이므로, 로컬에서 Firebase 를 시험하려면 `https://www.gstatic.com` 을 script-src 에, `https://firestore.googleapis.com` 과 `https://*.googleapis.com` 을 connect-src 에 추가해야 합니다. GitHub Pages 에는 이 헤더가 없습니다.

## 5. 스팸 방지 (나중에)

- 신청 폼이 공개되어 있으므로 봇 신청이 올 수 있습니다. 허니팟 칸과 형식 검사로 1차 차단하고 있습니다.
- 스팸이 늘면 Firebase App Check(reCAPTCHA)를 켜는 것을 권장합니다. 설정 후 Firestore 쓰기에 App Check 강제 적용을 켜면 됩니다.
