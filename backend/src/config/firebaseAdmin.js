// ============================================================================
// CENTRAL RESERVE — FIREBASE ADMIN SDK & LOCAL FIRESTORE PERSISTENCE ENGINE
// ============================================================================
// Connects to live Firebase Cloud Firestore when service account credentials or
// FIRESTORE_EMULATOR_HOST are present. Otherwise, seamlessly runs an identical
// Firestore-compatible API (collection, doc, where, orderBy, limit, batch,
// runTransaction) backed by backend/data/firestore-local.json so all 35
// collections, atomic double-entry transactions, and seed scripts work locally
// with zero external cloud setup required.
// ============================================================================

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const env = require('./env');
const { COLLECTIONS } = require('./constants');

let admin;
let adminAppApi;
let adminFirestoreApi;
try {
  admin = require('firebase-admin');
  adminAppApi = require('firebase-admin/app');
  adminFirestoreApi = require('firebase-admin/firestore');
} catch (e) {
  admin = null;
}

const LOCAL_DB_PATH = path.resolve(__dirname, '../../data/firestore-local.json');

class LocalDocumentSnapshot {
  constructor(id, data) {
    this.id = id;
    this._data = data ? JSON.parse(JSON.stringify(data)) : undefined;
    this.exists = this._data !== undefined;
  }
  data() {
    return this._data ? JSON.parse(JSON.stringify(this._data)) : undefined;
  }
}

class LocalQuerySnapshot {
  constructor(docs) {
    this.docs = docs;
    this.size = docs.length;
    this.empty = docs.length === 0;
  }
  forEach(cb) {
    this.docs.forEach(cb);
  }
}

class LocalDocumentReference {
  constructor(db, collectionName, docId) {
    this.db = db;
    this.collectionName = collectionName;
    this.id = docId || `doc_${crypto.randomBytes(8).toString('hex')}`;
    this.path = `${collectionName}/${this.id}`;
  }

  async get() {
    const col = this.db._getCollectionStore(this.collectionName);
    return new LocalDocumentSnapshot(this.id, col[this.id]);
  }

  async set(data, options = {}) {
    const col = this.db._getCollectionStore(this.collectionName);
    const cloned = JSON.parse(JSON.stringify(data));
    if (options.merge && col[this.id]) {
      col[this.id] = { ...col[this.id], ...cloned, id: this.id };
    } else {
      col[this.id] = { ...cloned, id: this.id };
    }
    this.db._persist();
    return this;
  }

  async update(partialData) {
    const col = this.db._getCollectionStore(this.collectionName);
    if (!col[this.id]) {
      throw new Error(`Document not found: ${this.path}`);
    }
    const cloned = JSON.parse(JSON.stringify(partialData));
    col[this.id] = { ...col[this.id], ...cloned, id: this.id };
    this.db._persist();
    return this;
  }

  async delete() {
    const col = this.db._getCollectionStore(this.collectionName);
    delete col[this.id];
    this.db._persist();
    return true;
  }
}

class LocalQuery {
  constructor(db, collectionName, filters = [], sorts = [], limitCount = null, offsetCount = 0) {
    this.db = db;
    this.collectionName = collectionName;
    this.filters = filters;
    this.sorts = sorts;
    this.limitCount = limitCount;
    this.offsetCount = offsetCount;
  }

  where(field, op, value) {
    return new LocalQuery(
      this.db,
      this.collectionName,
      [...this.filters, { field, op, value }],
      this.sorts,
      this.limitCount,
      this.offsetCount
    );
  }

  orderBy(field, direction = 'asc') {
    return new LocalQuery(
      this.db,
      this.collectionName,
      this.filters,
      [...this.sorts, { field, direction: direction.toLowerCase() }],
      this.limitCount,
      this.offsetCount
    );
  }

  limit(n) {
    return new LocalQuery(
      this.db,
      this.collectionName,
      this.filters,
      this.sorts,
      n,
      this.offsetCount
    );
  }

  offset(n) {
    return new LocalQuery(
      this.db,
      this.collectionName,
      this.filters,
      this.sorts,
      this.limitCount,
      n
    );
  }

  _matchFilter(docData, { field, op, value }) {
    const fieldVal = String(field)
      .split('.')
      .reduce((acc, k) => {
        if (!acc || typeof acc !== 'object') return undefined;
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') return undefined;
        return Object.prototype.hasOwnProperty.call(acc, k) ? acc[k] : undefined;
      }, docData);
    switch (op) {
      case '==':
        return fieldVal === value;
      case '!=':
        return fieldVal !== value;
      case '>':
        return fieldVal > value;
      case '>=':
        return fieldVal >= value;
      case '<':
        return fieldVal < value;
      case '<=':
        return fieldVal <= value;
      case 'in':
        return Array.isArray(value) && value.includes(fieldVal);
      case 'array-contains':
        return Array.isArray(fieldVal) && fieldVal.includes(value);
      default:
        return true;
    }
  }

  async get() {
    const col = this.db._getCollectionStore(this.collectionName);
    let entries = Object.entries(col).map(([id, data]) => ({ id, data }));

    for (const filter of this.filters) {
      entries = entries.filter((item) => this._matchFilter(item.data, filter));
    }

    if (this.sorts.length > 0) {
      entries.sort((a, b) => {
        for (const { field, direction } of this.sorts) {
          const va = a.data[field];
          const vb = b.data[field];
          if (va === vb) continue;
          const cmp = va > vb ? 1 : -1;
          return direction === 'desc' ? -cmp : cmp;
        }
        return 0;
      });
    }

    if (this.offsetCount > 0) {
      entries = entries.slice(this.offsetCount);
    }

    if (this.limitCount !== null && this.limitCount !== undefined) {
      entries = entries.slice(0, this.limitCount);
    }

    const snapshots = entries.map((e) => new LocalDocumentSnapshot(e.id, e.data));
    return new LocalQuerySnapshot(snapshots);
  }
}

class LocalCollectionReference extends LocalQuery {
  constructor(db, collectionName) {
    super(db, collectionName);
  }

  doc(docId) {
    const id = docId || `doc_${crypto.randomBytes(8).toString('hex')}`;
    return new LocalDocumentReference(this.db, this.collectionName, id);
  }

  async add(data) {
    const ref = this.doc();
    await ref.set(data);
    return ref;
  }
}

class LocalWriteBatch {
  constructor(db) {
    this.db = db;
    this.ops = [];
  }
  set(docRef, data, options = {}) {
    this.ops.push({ type: 'set', docRef, data, options });
    return this;
  }
  update(docRef, data) {
    this.ops.push({ type: 'update', docRef, data });
    return this;
  }
  delete(docRef) {
    this.ops.push({ type: 'delete', docRef });
    return this;
  }
  async commit() {
    this.db._suspendPersist = true;
    try {
      for (const op of this.ops) {
        if (op.type === 'set') await op.docRef.set(op.data, op.options);
        else if (op.type === 'update') await op.docRef.update(op.data);
        else if (op.type === 'delete') await op.docRef.delete();
      }
    } finally {
      this.db._suspendPersist = false;
      this.db._persist();
    }
  }
}

class LocalTransaction {
  constructor(db) {
    this.db = db;
    this.ops = [];
  }
  async get(refOrQuery) {
    return refOrQuery.get();
  }
  set(docRef, data, options = {}) {
    this.ops.push({ type: 'set', docRef, data, options });
    return this;
  }
  update(docRef, data) {
    this.ops.push({ type: 'update', docRef, data });
    return this;
  }
  delete(docRef) {
    this.ops.push({ type: 'delete', docRef });
    return this;
  }
}

class LocalFirestoreEngine {
  constructor(filePath) {
    this.filePath = filePath;
    this.mode = 'LOCAL_FIRESTORE_COMPATIBLE_ENGINE';
    this._suspendPersist = false;
    this._txQueue = Promise.resolve();
    this.store = {};
    this._load();
  }

  _load() {
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf-8');
        this.store = JSON.parse(raw);
      } else {
        this.store = {};
      }
    } catch (err) {
      this.store = {};
    }
  }

  _persist() {
    if (this._suspendPersist) return;
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(this.filePath, JSON.stringify(this.store, null, 2), 'utf-8');
    } catch (err) {
      console.error('Failed to persist local Firestore store:', err.message);
    }
  }

  _getCollectionStore(name) {
    if (!this.store[name]) {
      this.store[name] = {};
    }
    return this.store[name];
  }

  collection(name) {
    return new LocalCollectionReference(this, name);
  }

  batch() {
    return new LocalWriteBatch(this);
  }

  async runTransaction(updateFunction) {
    // Serialize all local transactions through a Promise mutex so concurrent
    // writes never race on shared balances or overwrite each other on rollback.
    let releaseLock;
    const prev = this._txQueue;
    this._txQueue = new Promise((resolve) => {
      releaseLock = resolve;
    });
    await prev;

    const snapshotBackup = JSON.parse(JSON.stringify(this.store));
    const tx = new LocalTransaction(this);
    try {
      const result = await updateFunction(tx);
      this._suspendPersist = true;
      for (const op of tx.ops) {
        if (op.type === 'set') await op.docRef.set(op.data, op.options);
        else if (op.type === 'update') await op.docRef.update(op.data);
        else if (op.type === 'delete') await op.docRef.delete();
      }
      this._suspendPersist = false;
      this._persist();
      return result;
    } catch (err) {
      this._suspendPersist = false;
      this.store = snapshotBackup;
      this._persist();
      throw err;
    } finally {
      releaseLock();
    }
  }

  clearAllCollections() {
    this.store = {};
    this._persist();
  }
}

let dbInstance = null;
let firebaseMode = 'LOCAL_FIRESTORE_COMPATIBLE';

function initializeFirebase() {
  if (dbInstance) {
    return { db: dbInstance, mode: firebaseMode };
  }

  const hasLiveCredentials =
    Boolean(env.FIREBASE_CLIENT_EMAIL && env.FIREBASE_PRIVATE_KEY) ||
    Boolean(env.FIRESTORE_EMULATOR_HOST);

  if (hasLiveCredentials) {
    try {
      if (admin && admin.apps && !admin.apps.length && typeof admin.initializeApp === 'function' && admin.credential) {
        // firebase-admin v13 compat path
        if (env.FIRESTORE_EMULATOR_HOST) {
          admin.initializeApp({
            projectId: env.FIREBASE_PROJECT_ID,
            storageBucket: env.FIREBASE_STORAGE_BUCKET,
          });
          firebaseMode = 'FIREBASE_EMULATOR';
        } else {
          admin.initializeApp({
            credential: admin.credential.cert({
              projectId: env.FIREBASE_PROJECT_ID,
              clientEmail: env.FIREBASE_CLIENT_EMAIL,
              privateKey: env.FIREBASE_PRIVATE_KEY,
            }),
            storageBucket: env.FIREBASE_STORAGE_BUCKET,
          });
          firebaseMode = 'FIREBASE_CLOUD_FIRESTORE';
        }
        dbInstance = admin.firestore();
        return { db: dbInstance, mode: firebaseMode };
      }

      // firebase-admin v14 modular path
      if (adminAppApi && adminFirestoreApi) {
        const { initializeApp, cert, getApps } = adminAppApi;
        const { getFirestore } = adminFirestoreApi;
        const existing = getApps();
        let app = existing && existing.length ? existing[0] : null;
        if (!app) {
          if (env.FIRESTORE_EMULATOR_HOST) {
            app = initializeApp({
              projectId: env.FIREBASE_PROJECT_ID,
              storageBucket: env.FIREBASE_STORAGE_BUCKET,
            });
            firebaseMode = 'FIREBASE_EMULATOR';
          } else {
            app = initializeApp({
              credential: cert({
                projectId: env.FIREBASE_PROJECT_ID,
                clientEmail: env.FIREBASE_CLIENT_EMAIL,
                privateKey: env.FIREBASE_PRIVATE_KEY,
              }),
              projectId: env.FIREBASE_PROJECT_ID,
              storageBucket: env.FIREBASE_STORAGE_BUCKET,
            });
            firebaseMode = 'FIREBASE_CLOUD_FIRESTORE';
          }
        } else {
          firebaseMode = env.FIRESTORE_EMULATOR_HOST ? 'FIREBASE_EMULATOR' : 'FIREBASE_CLOUD_FIRESTORE';
        }
        dbInstance = getFirestore(app);
        return { db: dbInstance, mode: firebaseMode };
      }

      throw new Error('firebase-admin SDK API not available');
    } catch (err) {
      console.warn(
        '[CENTRAL RESERVE] Live Firebase initialization failed, falling back to Local Firestore Engine:',
        err.message
      );
    }
  }

  dbInstance = new LocalFirestoreEngine(LOCAL_DB_PATH);
  firebaseMode = 'LOCAL_FIRESTORE_COMPATIBLE';
  return { db: dbInstance, mode: firebaseMode };
}

function attachLiveClearAll(dbInstance) {
  dbInstance.clearAllCollections = async function clearAllCollections() {
    const names = Object.values(COLLECTIONS);
    for (const name of names) {
      const refs = await dbInstance.collection(name).listDocuments();
      for (let i = 0; i < refs.length; i += 400) {
        const batch = dbInstance.batch();
        refs.slice(i, i + 400).forEach((ref) => batch.delete(ref));
        await batch.commit();
      }
    }
  };
}

const { db, mode } = initializeFirebase();
if (mode !== 'LOCAL_FIRESTORE_COMPATIBLE') {
  attachLiveClearAll(db);
}

module.exports = {
  db,
  mode,
  firebaseMode: mode,
  admin,
  initializeFirebase,
};
