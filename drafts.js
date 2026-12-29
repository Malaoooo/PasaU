/* IndexedDB stores the original File objects without uploading them or encoding them in localStorage. */
window.PasaDrafts = (function () {
  var connection, writes = Promise.resolve();
  function open() {
    if (!connection) connection = new Promise(function (resolve, reject) {
      var request = indexedDB.open('pasau-drafts', 1);
      request.onupgradeneeded = function () { request.result.createObjectStore('drafts'); };
      request.onsuccess = function () { resolve(request.result); };
      request.onerror = function () { reject(request.error); };
    });
    return connection;
  }
  function request(key, method, data) {
    var job = writes.then(open).then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction('drafts', method === 'get' ? 'readonly' : 'readwrite');
        var store = tx.objectStore('drafts');
        var op = method === 'put' ? store.put(data, key) : store[method](key);
        tx.oncomplete = function () { resolve(op.result); };
        tx.onabort = function () { reject(tx.error); };
      });
    });
    writes = job.catch(function () {});
    return job;
  }
  function forUser(uid, preset) {
    var prefix = 'market';
    try {
      if (sessionStorage.getItem('pasau-demo')) {
        if (!sessionStorage.getItem('pasau-draft-key')) sessionStorage.setItem('pasau-draft-key', crypto.randomUUID());
        prefix = 'demo:' + sessionStorage.getItem('pasau-draft-key');
      }
    } catch (e) { prefix = 'local'; }
    var key = [prefix, uid, preset?.relist ? 'receipt:'+preset.relist : (preset && preset.title || '')];
    return {
      read: function () { return request(key, 'get'); },
      save: function (value) { return request(key, 'put', value); },
      clear: function () { return request(key, 'delete'); }
    };
  }
  function clearAccount(uid) {
    var prefix = sessionStorage.getItem('pasau-demo') ? 'demo:' + sessionStorage.getItem('pasau-draft-key') : 'market';
    return request(IDBKeyRange.bound([prefix, uid], [prefix, uid, []]), 'delete');
  }
  return { forUser: forUser, clearAccount: clearAccount };
})();
