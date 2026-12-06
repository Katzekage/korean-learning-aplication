/**
 * Cross-browser storage service using IndexedDB + localStorage fallback
 * Provides better persistence and sync across browser tabs on same device
 */

const DB_NAME = 'KoreanLearner';
const DB_VERSION = 1;
const STORES = {
  progress: 'progress',
  vocabXP: 'vocabXP',
  sprintHistory: 'sprintHistory',
  settings: 'settings',
};

class StorageService {
  constructor() {
    this.db = null;
    this.ready = this.initDB();
  }

  async initDB() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        this.db = request.result;
        this.syncWithLocalStorage();
        resolve(this.db);
      };

      request.onupgradeneeded = (event) => {
        const db = event.target.result;
        
        // Create object stores
        Object.values(STORES).forEach(store => {
          if (!db.objectStoreNames.contains(store)) {
            db.createObjectStore(store);
          }
        });
      };
    });
  }

  async set(storeName, key, value) {
    await this.ready;
    
    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction([storeName], 'readwrite');
      const store = transaction.objectStore(storeName);
      const request = store.put(value, key);

      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        // Also sync to localStorage as fallback
        localStorage.setItem(`${storeName}:${key}`, JSON.stringify(value));
        resolve();
      };
    });
  }

  async get(storeName, key) {
    await this.ready;

    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction([storeName], 'readonly');
      const store = transaction.objectStore(storeName);
      const request = store.get(key);

      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        if (request.result !== undefined) {
          resolve(request.result);
        } else {
          // Fallback to localStorage
          const stored = localStorage.getItem(`${storeName}:${key}`);
          resolve(stored ? JSON.parse(stored) : null);
        }
      };
    });
  }

  async remove(storeName, key) {
    await this.ready;

    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction([storeName], 'readwrite');
      const store = transaction.objectStore(storeName);
      const request = store.delete(key);

      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        localStorage.removeItem(`${storeName}:${key}`);
        resolve();
      };
    });
  }

  async getAll(storeName) {
    await this.ready;

    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction([storeName], 'readonly');
      const store = transaction.objectStore(storeName);
      const request = store.getAll();

      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        resolve(request.result);
      };
    });
  }

  async clear(storeName) {
    await this.ready;

    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction([storeName], 'readwrite');
      const store = transaction.objectStore(storeName);
      const request = store.clear();

      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        // Clear localStorage entries too
        Object.keys(localStorage).forEach(key => {
          if (key.startsWith(`${storeName}:`)) {
            localStorage.removeItem(key);
          }
        });
        resolve();
      };
    });
  }

  syncWithLocalStorage() {
    // Listen for storage changes from other tabs/windows on same device
    window.addEventListener('storage', (event) => {
      if (event.key && event.newValue) {
        try {
          const [storeName, key] = event.key.split(':');
          if (Object.values(STORES).includes(storeName)) {
            const value = JSON.parse(event.newValue);
            this.set(storeName, key, value).catch(console.error);
          }
        } catch (err) {
          console.error('Storage sync error:', err);
        }
      }
    });
  }

  // Helper methods for specific data
  async saveProgress(chapterId, cardId, result) {
    const progress = (await this.get(STORES.progress, 'all')) || {};
    if (!progress[chapterId]) {
      progress[chapterId] = { cards: {}, stats: {} };
    }
    progress[chapterId].cards[cardId] = {
      ...result,
      timestamp: Date.now(),
    };
    await this.set(STORES.progress, 'all', progress);
  }

  async loadProgress(chapterId) {
    const progress = (await this.get(STORES.progress, 'all')) || {};
    return progress[chapterId] || null;
  }

  async saveVocabXP(vocab) {
    await this.set(STORES.vocabXP, 'all', vocab);
  }

  async loadVocabXP() {
    return (await this.get(STORES.vocabXP, 'all')) || {};
  }

  async saveSprint(sprint) {
    const history = (await this.get(STORES.sprintHistory, 'all')) || [];
    history.push({ ...sprint, timestamp: Date.now() });
    await this.set(STORES.sprintHistory, 'all', history);
  }

  async loadSprintHistory() {
    return (await this.get(STORES.sprintHistory, 'all')) || [];
  }

  async saveSettings(settings) {
    await this.set(STORES.settings, 'all', settings);
  }

  async loadSettings() {
    return (await this.get(STORES.settings, 'all')) || {};
  }
}

// Export singleton instance
export const storage = new StorageService();
export default StorageService;
