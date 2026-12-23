import { adminFirestore } from './firebaseRuntime';

/** Deduplicate and bound multi-document reads; retain missing snapshots for callers. */
export async function projectedDocuments(collection: string, ids: string[], fields?: string[]) {
  const unique = [...new Set(ids.filter(Boolean))];
  const documents: FirebaseFirestore.DocumentSnapshot[] = [];
  for (let offset = 0; offset < unique.length; offset += 100) {
    const refs = unique.slice(offset, offset + 100).map(id => adminFirestore.collection(collection).doc(id));
    documents.push(...await (fields ? adminFirestore.getAll(...refs, { fieldMask: fields }) : adminFirestore.getAll(...refs)));
  }
  return documents;
}
