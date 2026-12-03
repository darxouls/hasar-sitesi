/* Eleman hasar sınıfı motoru, Tablo 2.1 ve 2.1.1–2.1.5 (Ek-1, 59-15 … 59-17).
 * src/hasar/element_rules.py ile birebir aynı kurallar. tests/test_web_parity.py ikisini karşılaştırır.
 * Hiçbir veri sunucuya gönderilmez; her şey tarayıcıda çalışır. */
(function (root) {
  "use strict";

  var NAMES = ["O", "A", "B", "C", "D"];
  var CRACK_A_MAX_MM = 0.5;
  var CRACK_B_MAX_MM = 3.0;
  var BUCKLING_RATIO = 1 / 20;
  var BUCKLING_ABS_MM = 15.0;

  var KINDS = {
    crack:                 { tr: "Çatlak" },
    cover_spalling:        { tr: "Kabuk betonu dökülmesi" },
    cover_crushing:        { tr: "Kabuk betonu ezilmesi" },
    rebar_buckling:        { tr: "Boyuna donatı burkulması" },
    rebar_fracture:        { tr: "Donatı kopması (boyuna veya enine)" },
    core_crushing:         { tr: "Çekirdek betonu ezilmesi" },
    permanent_shortening:  { tr: "Kalıcı boy kısalması" },
    permanent_deformation: { tr: "Kalıcı kayma şekil değiştirmesi" },
    corrosion:             { tr: "Korozyon" },
    shrinkage_crack:       { tr: "Rötre çatlağı" }
  };

  function num(v) {
    return (v === null || v === undefined || v === "" || isNaN(v)) ? null : Number(v);
  }

  /* Bulguların en yüksek sınıfını verir. reasons ve unknown dizilerini doldurur. */
  function classOf(findings, reasons, unknown) {
    var cls = 0;
    findings.forEach(function (f) {
      var k = f.kind, label = KINDS[k].tr;
      if (k === "corrosion" || k === "shrinkage_crack") {
        reasons.push(label + ": deprem hasarı sayılmaz (2.1.1).");
        return;
      }
      if (k === "crack") {
        var w = num(f.crack_width_mm);
        if (w === null) {
          cls = Math.max(cls, 1);
          unknown.push("çatlak genişliği (çatlak ölçerle en geniş noktada ölçün)");
          return;
        }
        var c = w <= CRACK_A_MAX_MM ? 1 : (w <= CRACK_B_MAX_MM ? 2 : 3);
        reasons.push("Çatlak w = " + w + " mm → " + NAMES[c] + " (Tablo 2.1).");
        cls = Math.max(cls, c);
      } else if (k === "cover_spalling" || k === "cover_crushing") {
        reasons.push(label + " → B (Tablo 2.1).");
        cls = Math.max(cls, 2);
      } else if (k === "rebar_buckling") {
        var d = num(f.buckling_mm), s = num(f.stirrup_spacing_mm);
        if (d === null || s === null) {
          cls = Math.max(cls, 3);
          unknown.push("burkulma δ ve etriye aralığı s (Şekil 2.3, 2.4)");
          return;
        }
        // δ, s/20'yi veya 15 mm'yi aşarsa D. Eşitlik metinde tanımsız; ihtiyatlı biçimde D okunur.
        var isD = d >= s * BUCKLING_RATIO || d >= BUCKLING_ABS_MM;
        var cb = isD ? 4 : 3;
        reasons.push("Donatı burkulması δ = " + d + " mm, s = " + s + " mm → " + NAMES[cb] + " (2.1.4, 2.1.5).");
        cls = Math.max(cls, cb);
      } else {
        reasons.push(label + " → D (2.1.5).");
        cls = Math.max(cls, 4);
      }
    });
    return cls;
  }

  /* girdi: { findings: [{kind, origin, crack_width_mm, buckling_mm, stirrup_spacing_mm}], fully_observed }
   * origin: "earthquake" | "pre_existing" | "uncertain"
   * çıktı: { status, damage_class, lower, upper, reasons, missing } (sınıflar 0..4, yoksa null) */
  function assessElement(el) {
    var certain = [], uncertain = [];
    (el.findings || []).forEach(function (f) {
      if (f.origin === "earthquake") certain.push(f);
      else if (f.origin === "uncertain") uncertain.push(f);
    });
    var reasons = [], unknown = [];
    var clsC = classOf(certain, reasons, unknown);

    if (unknown.length) {
      return { status: "needs_measurement", damage_class: null, lower: clsC, upper: null,
               reasons: reasons, missing: unknown };
    }

    var uReasons = [], uUnknown = [];
    var clsAll = classOf(certain.concat(uncertain), uReasons, uUnknown);
    if (uncertain.length && (clsAll > clsC || uUnknown.length)) {
      return { status: "needs_review", damage_class: null, lower: clsC,
               upper: uUnknown.length ? 4 : clsAll,
               reasons: reasons.concat(uReasons), missing: uUnknown };
    }

    if (!el.fully_observed && clsC < 4) {
      return { status: "incomplete_coverage", damage_class: null, lower: clsC, upper: null,
               reasons: reasons, missing: [] };
    }

    if (!reasons.length) {
      reasons.push("Tam gözlenmiş elemanda depremden kaynaklanan hasar görülmedi → O (2.1.1).");
    }
    return { status: "classified", damage_class: clsC, lower: clsC, upper: clsC,
             reasons: reasons, missing: [] };
  }

  var api = { assessElement: assessElement, NAMES: NAMES, KINDS: KINDS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.HasarEngine = api;
})(typeof self !== "undefined" ? self : this);
