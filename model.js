/* Fotoğraftan hasar sınıfı tahmini (ConvNeXt-Tiny, ONNX, tarayıcıda çalışır).
 * Fotoğraf hiçbir sunucuya gönderilmez; model dosyası bir kez indirilir, hesap bu cihazda yapılır.
 * Ön işleme Colab not defteriyle aynıdır: kenarları kesmeden kare yap (gri 114 dolgu) → 384×384 →
 * ImageNet ortalama/std normalizasyonu → yatay çevrilmiş kopyayla ortalama (TTA). */
(function () {
  var CFG = {
    url: "model/hasar_convnext_int8.onnx",
    size: 384,
    classes: ["O", "A", "B", "C", "D"],
    mean: [0.485, 0.456, 0.406],
    std: [0.229, 0.224, 0.225],
    pad: 114,
    threshold: 0.7          // bu güvenin altında "emin değilim"
  };
  var sessionPromise = null;

  function load() {
    if (!sessionPromise) {
      if (!window.ort) return Promise.reject(new Error("onnxruntime-web yüklenemedi"));
      ort.env.wasm.numThreads = 1;
      sessionPromise = ort.InferenceSession.create(CFG.url, { executionProviders: ["wasm"] })
        .catch(function (e) { sessionPromise = null; throw e; });
    }
    return sessionPromise;
  }

  function toTensor(img, flip) {
    var S = CFG.size, c = document.createElement("canvas");
    c.width = S; c.height = S;
    var g = c.getContext("2d");
    g.fillStyle = "rgb(" + CFG.pad + "," + CFG.pad + "," + CFG.pad + ")";
    g.fillRect(0, 0, S, S);
    var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height, k = S / Math.max(w, h);
    var dw = Math.round(w * k), dh = Math.round(h * k);
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
    if (flip) { g.translate(S, 0); g.scale(-1, 1); }
    g.drawImage(img, Math.round((S - dw) / 2), Math.round((S - dh) / 2), dw, dh);
    var px = g.getImageData(0, 0, S, S).data, n = S * S, out = new Float32Array(3 * n);
    for (var i = 0; i < n; i++) {
      for (var ch = 0; ch < 3; ch++) {
        out[ch * n + i] = (px[i * 4 + ch] / 255 - CFG.mean[ch]) / CFG.std[ch];
      }
    }
    return out;
  }

  function softmax(a) {
    var m = Math.max.apply(null, a), e = a.map(function (x) { return Math.exp(x - m); });
    var s = e.reduce(function (x, y) { return x + y; }, 0);
    return e.map(function (x) { return x / s; });
  }

  function predict(img) {
    return load().then(function (s) {
      var n = CFG.size * CFG.size * 3, data = new Float32Array(2 * n);
      data.set(toTensor(img, false), 0);
      data.set(toTensor(img, true), n);
      var feeds = {}; feeds[s.inputNames[0]] = new ort.Tensor("float32", data, [2, 3, CFG.size, CFG.size]);
      return s.run(feeds).then(function (r) {
        var L = r[s.outputNames[0]].data, K = CFG.classes.length;
        var p1 = softmax(Array.prototype.slice.call(L, 0, K)), p2 = softmax(Array.prototype.slice.call(L, K, 2 * K));
        var p = p1.map(function (x, i) { return (x + p2[i]) / 2; });
        var order = p.map(function (x, i) { return i; }).sort(function (a, b) { return p[b] - p[a]; });
        return { probs: p, top: CFG.classes[order[0]], conf: p[order[0]],
                 second: CFG.classes[order[1]], conf2: p[order[1]], sure: p[order[0]] >= CFG.threshold };
      });
    });
  }

  window.HasarModel = { predict: predict, load: load, CFG: CFG };
})();
