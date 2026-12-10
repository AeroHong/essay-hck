// physlab과 동일한 Firebase 프로젝트를 공유한다(Firestore의 users 컬렉션, 로그인 계정을 그대로 재사용하기 위함).
import { initializeApp } from 'firebase/app'
import { getAuth, GoogleAuthProvider, connectAuthEmulator, signInWithCredential } from 'firebase/auth'
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, memoryLocalCache, connectFirestoreEmulator } from 'firebase/firestore'
import { getStorage } from 'firebase/storage'
import { getDatabase } from 'firebase/database'

const firebaseConfig = {
  apiKey: "AIzaSyAKp3ooZkJPJE-SZrL6srfmmuWIFafAayY",
  // 학교망이 *.firebaseapp.com을 막는 경우가 있어 로그인 창을 essay 호스팅 주소에서 연다.
  // (Google Cloud 'Web client (auto created by Google Service)'에
  //  https://essay-hck.web.app/__/auth/handler 가 리디렉션 URI로 등록되어 있어야 한다)
  authDomain: "essay-hck.web.app",
  projectId: "equipotential-surface",
  storageBucket: "equipotential-surface.firebasestorage.app",
  messagingSenderId: "60344638100",
  appId: "1:60344638100:web:ee101c5cf8b67c86d2b281",
  measurementId: "G-PHST60W9XC",
  // Realtime Database — 실시간 접속/입력 현황(presence)용. Firestore와 달리 onDisconnect()가
  // 있어야 "연결이 끊기면 자동으로 오프라인 처리"가 가능해서 이 용도로만 별도로 쓴다.
  // Firebase 콘솔에서 Realtime Database 인스턴스를 만들면 발급되는 주소를 .env.local의
  // VITE_FIREBASE_DATABASE_URL에 넣어야 한다(.env.local.example 참고). 비어있으면 presence
  // 기능은 조용히 꺼진 채로 동작한다(usePresence.js가 db가 없으면 아무것도 하지 않음).
  databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL || undefined
}

// 개발용 에뮬레이터 모드 — `npm run dev:emu`(VITE_USE_EMULATORS=1)일 때만. 운영 빌드(vite build)에서는
// import.meta.env.DEV가 false라 절대 켜지지 않는다. 가짜 프로젝트(demo-essay)라 실제 데이터에 닿지 않는다.
const USE_EMULATORS = import.meta.env.DEV && import.meta.env.VITE_USE_EMULATORS === '1'
if (USE_EMULATORS) {
  firebaseConfig.projectId = 'demo-essay'
  firebaseConfig.authDomain = 'localhost'
  firebaseConfig.databaseURL = undefined
}

const app = initializeApp(firebaseConfig)

export const auth = getAuth(app)
// IndexedDB 영속 캐시 — 아직 서버 확인을 못 받은 쓰기(자동저장)가 메모리에만 있으면 탭을
// 닫거나 새로고침하는 순간 사라졌다. 영속 캐시에선 쓰기가 로컬에 먼저 기록되고, 다시 접속하면
// 같은 계정으로 자동 재전송되며, 그사이 불러오기(getDoc)에도 로컬 변경분이 반영된다.
// 여러 탭을 동시에 열어도 동작하도록 multi-tab 관리자를 쓴다(학생 기기는 모두 개인 기기).
export const db = initializeFirestore(app, {
  localCache: USE_EMULATORS ? memoryLocalCache() : persistentLocalCache({ tabManager: persistentMultipleTabManager() })
})
if (USE_EMULATORS) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  connectFirestoreEmulator(db, '127.0.0.1', 8080)
  // 자동 시험용: 에뮬레이터는 서명 없는 가짜 구글 토큰을 받아 준다.
  window.__emuSignIn = (email, name) => signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({
    sub: email, email, email_verified: true, name
  })))
}
export const storage = getStorage(app)
export const googleProvider = new GoogleAuthProvider()
// 브라우저에 구글 계정이 여러 개(개인·학교) 로그인돼 있으면, 이 설정이 없을 때 직전에 쓴 계정으로
// 말없이 들어가 버려 같은 학생의 제출물이 두 계정에 따로 생겼다 — 매번 계정 선택 화면을 띄운다.
googleProvider.setCustomParameters({ prompt: 'select_account' })
// databaseURL이 아직 설정되지 않은 환경(RTDB 미생성)에서는 getDatabase()가 즉시 던지므로,
// presence 기능이 없어도 앱 전체가 죽지 않도록 감싼다.
export const rtdb = firebaseConfig.databaseURL ? getDatabase(app) : null

export default app
