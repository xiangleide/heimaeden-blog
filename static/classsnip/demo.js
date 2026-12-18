(() => {
  const byId = id => document.getElementById(id);
  const button = byId("pick-button"), star = byId("pick-star");
  const raw = byId("raw-code"), mapped = byId("mapped-code");
  const output = byId("snippet"), feedback = byId("copy-feedback");
  let svg = false, converted = false, used = false;
  function render() {
    const icon = star.querySelector("svg").outerHTML;
    raw.textContent = svg ? "SVG" : "CSS";
    mapped.textContent = svg ? "React JSX" : "Tailwind";
    for (const [control, active] of [[button, !svg], [star, svg], [raw, !converted], [mapped, converted]]) {
      control.setAttribute("aria-pressed", String(active));
    }
    if (svg) {
      output.textContent = converted ? icon.replace("stroke-width", "strokeWidth")
        : icon.replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ');
    } else {
      output.textContent = converted
        ? "bg-[#047857] text-white px-[18px] py-[10px] rounded-[12px]"
        : "background: #047857;\ncolor: #fff;\npadding: 10px 18px;\nborder-radius: 12px;";
    }
    feedback.textContent = "Sample outputs only. No extension needed.";
  }
  function countUse() {
    if (!used) window.studioCount?.("inspect");
    used = true;
  }
  for (const control of [button, star, raw, mapped]) {
    control.onclick = () => {
      if (control === button || control === star) svg = control === star;
      else converted = control === mapped;
      render();
      countUse();
    };
  }
  byId("copy-code").onclick = async () => {
    countUse();
    try {
      await navigator.clipboard.writeText(output.textContent);
      feedback.textContent = "Copied to clipboard.";
    } catch {
      const range = document.createRange();
      range.selectNodeContents(output);
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      feedback.textContent = "Code selected. Use your device’s Copy command.";
    }
  };
  render();
  byId("demo").hidden = false;
})();
