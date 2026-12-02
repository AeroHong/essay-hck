import { addDoc, collection, deleteDoc, doc, getDocs, query, serverTimestamp, updateDoc, where } from 'firebase/firestore'
import { auth, db } from '../firebase.js'

// 내 실험 설계(essayDataDesigns) — 공동 데이터 수집 설계를 저장해 두고 다른 배정에서 다시 쓴다.
// 문서: { title, design, createdBy, createdAt, updatedAt }. 만든 교사만 읽고 고친다(firestore.rules).

const DESIGNS = 'essayDataDesigns'

/** 내 설계 목록 — 최근에 고친 순 */
export async function listMyDesigns(uid) {
  const snap = await getDocs(query(collection(db, DESIGNS), where('createdBy', '==', uid)))
  const list = snap.docs.map(d => ({ id: d.id, ...d.data() }))
  const time = x => x.updatedAt?.toMillis?.() || x.createdAt?.toMillis?.() || 0
  return list.sort((a, b) => time(b) - time(a))
}

export async function saveDesign(design) {
  const ref = await addDoc(collection(db, DESIGNS), {
    title: design.title || '(이름 없는 설계)',
    design,
    createdBy: auth.currentUser?.uid || '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  })
  return ref.id
}

export async function updateDesign(id, design) {
  await updateDoc(doc(db, DESIGNS, id), { title: design.title || '(이름 없는 설계)', design, updatedAt: serverTimestamp() })
}

export async function deleteDesign(id) {
  await deleteDoc(doc(db, DESIGNS, id))
}
