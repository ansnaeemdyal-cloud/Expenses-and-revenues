// صفحة انقطاع الاتصال داخل تطبيق Android: إعادة فتح نسخة Netlify عند توفر الإنترنت
(function () {
  var target = (window.__APP_URL__ || '').trim() || './';
  var btn = document.getElementById('retry');
  var hint = document.getElementById('hint');

  function go() {
    btn.disabled = true;
    hint.textContent = 'جارِ المحاولة...';
    // نتحقق أولاً أن الموقع يستجيب حتى لا نعود لصفحة خطأ فارغة
    var url = target === './' ? target : target.replace(/\/+$/, '') + '/';
    fetch(url, { method: 'HEAD', cache: 'no-store', mode: 'no-cors' })
      .then(function () {
        window.location.replace(url);
      })
      .catch(function () {
        btn.disabled = false;
        hint.textContent = 'ما زال الاتصال مقطوعاً، حاول بعد قليل.';
      });
  }

  btn.addEventListener('click', go);
  // إعادة المحاولة تلقائياً عند عودة الإنترنت
  window.addEventListener('online', go);
})();
