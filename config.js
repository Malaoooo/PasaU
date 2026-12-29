// Supabase connection for every page. The publishable key is public by design; Row Level Security guards the data.
// Never put the secret / service_role key here.
// Optional public VAPID key. Keep the matching private key in the push worker only.
window.PASAU_PUSH_KEY = '';
window.UC_CONFIG = {
  url: 'https://rwxuygrbulskexgejbhm.supabase.co',
  key: 'sb_publishable_S9xwn5Ab9ooDhjSu_baQcg_jOtdnzxO'
};

// The demo stores newly uploaded images in the tab, outside the static photo directory.
window.UCListingPhoto = function (db, path) {
  return (window.PasaUDemo && window.PasaUDemo.photo(path)) ||
    db.storage.from('listing-photos').getPublicUrl(path).data.publicUrl;
};
