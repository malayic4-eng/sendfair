(function () {
  const header = document.querySelector(".site-header");
  const toggle = document.querySelector(".nav-toggle");
  const nav = document.querySelector(".nav");

  if (header) {
    const onScroll = () => header.classList.toggle("scrolled", window.scrollY > 4);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
  }

  if (toggle && nav) {
    toggle.addEventListener("click", () => {
      const open = nav.classList.toggle("open");
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
    });
    nav.querySelectorAll("a").forEach((link) => {
      link.addEventListener("click", () => {
        nav.classList.remove("open");
        toggle.setAttribute("aria-expanded", "false");
      });
    });
  }

  document.querySelectorAll(".drop > button.nav-link").forEach((button) => {
    button.addEventListener("click", (event) => {
      if (window.matchMedia("(max-width: 1200px)").matches) {
        event.preventDefault();
        button.parentElement.classList.toggle("open");
        button.setAttribute("aria-expanded", button.parentElement.classList.contains("open") ? "true" : "false");
      }
    });
  });

  const dialog = document.querySelector("#search-dialog");
  const searchOpen = document.querySelector("#open-search");
  const searchInput = document.querySelector("#search-input");
  const searchResults = document.querySelector("#search-results");

  function dogList() {
    return Array.isArray(window.WATTLE_DOGS) ? window.WATTLE_DOGS : [];
  }

  function renderSearch(query) {
    if (!searchResults) return;
    const q = query.trim().toLowerCase();
    const dogs = dogList().filter((dog) => {
      if (!q) return true;
      return [dog.name, dog.sex, dog.coat, dog.state, dog.status, dog.age].join(" ").toLowerCase().includes(q);
    });
    searchResults.replaceChildren();
    if (!dogs.length) {
      const empty = document.createElement("p");
      empty.className = "empty";
      empty.textContent = "No cavoodle matches that search.";
      searchResults.appendChild(empty);
      return;
    }
    dogs.forEach((dog) => {
      const link = document.createElement("a");
      link.className = "search-hit";
      link.href = "/dogs/" + dog.slug + "/";
      const img = document.createElement("img");
      img.src = "/assets/photos/" + dog.photo;
      img.alt = "";
      const text = document.createElement("span");
      const name = document.createElement("strong");
      name.textContent = "Meet " + dog.name;
      text.append(name, document.createElement("br"), "$" + dog.fee + " · " + dog.sex + " · " + dog.state + " · " + dog.status);
      link.append(img, text);
      searchResults.appendChild(link);
    });
  }

  if (dialog && searchOpen && searchInput) {
    searchOpen.addEventListener("click", () => {
      dialog.showModal();
      searchInput.value = "";
      renderSearch("");
      searchInput.focus();
    });
    searchInput.addEventListener("input", () => renderSearch(searchInput.value));
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close();
    });
  }

  document.querySelectorAll(".thumbs button").forEach((button) => {
    button.addEventListener("click", () => {
      const main = document.querySelector(".gallery img.main");
      if (!main) return;
      main.src = button.dataset.src;
      main.alt = button.dataset.alt || main.alt;
      document.querySelectorAll(".thumbs button").forEach((item) => item.setAttribute("aria-pressed", item === button ? "true" : "false"));
    });
  });

  const grid = document.querySelector("[data-dog-grid]");
  if (grid) {
    const cards = [...grid.querySelectorAll(".dog-card")];
    const count = document.querySelector("[data-filter-count]");
    const chips = [...document.querySelectorAll("[data-filter]")];
    const params = new URLSearchParams(location.search);
    let sex = params.get("sex") || "all";
    let status = params.get("status") || "all";

    function apply() {
      let shown = 0;
      cards.forEach((card) => {
        const okSex = sex === "all" || card.dataset.sex === sex;
        const okStatus = status === "all" || card.dataset.status === status;
        const show = okSex && okStatus;
        card.classList.toggle("hidden", !show);
        if (show) shown += 1;
      });
      chips.forEach((chip) => {
        const pressed = (chip.dataset.filter === "sex" && chip.dataset.value === sex) || (chip.dataset.filter === "status" && chip.dataset.value === status);
        chip.setAttribute("aria-pressed", pressed ? "true" : "false");
      });
      if (count) count.textContent = shown === 1 ? "Showing 1 cavoodle" : `Showing ${shown} cavoodles`;
      const empty = document.querySelector("[data-filter-empty]");
      if (empty) empty.classList.toggle("hidden", shown !== 0);
    }

    chips.forEach((chip) => {
      chip.addEventListener("click", () => {
        if (chip.dataset.filter === "sex") sex = chip.dataset.value;
        if (chip.dataset.filter === "status") status = chip.dataset.value;
        const next = new URLSearchParams();
        if (sex !== "all") next.set("sex", sex);
        if (status !== "all") next.set("status", status);
        const query = next.toString();
        history.replaceState(null, "", query ? `?${query}` : location.pathname);
        apply();
      });
    });
    apply();
  }

  function storeEnquiry(kind, data) {
    const key = "wattleheart-enquiries";
    const all = JSON.parse(localStorage.getItem(key) || "[]");
    const ref = "WH-" + Math.floor(1000 + Math.random() * 9000);
    all.unshift({ ref, kind, at: new Date().toISOString(), data });
    localStorage.setItem(key, JSON.stringify(all.slice(0, 20)));
    return ref;
  }

  function fieldValue(form, name) {
    const el = form.elements[name];
    return el ? String(el.value || "").trim() : "";
  }

  function mark(form, name, ok) {
    const el = form.elements[name];
    if (!el) return ok;
    const label = el.closest("label");
    if (label) label.classList.toggle("invalid", !ok);
    return ok;
  }

  function requireFields(form, names) {
    let ok = true;
    names.forEach((name) => {
      const value = fieldValue(form, name);
      const el = form.elements[name];
      let valid = value.length > 0;
      if (el && el.type === "email") valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
      if (name === "phone") valid = value.replace(/\D/g, "").length >= 8;
      if (!mark(form, name, valid)) ok = false;
    });
    return ok;
  }

  document.querySelectorAll("form[data-simple-form]").forEach((form) => {
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const names = [...form.querySelectorAll("[name]")].map((el) => el.name).filter((name, index, list) => list.indexOf(name) === index && form.elements[name].required);
      if (!requireFields(form, names)) return;
      const data = {};
      [...form.elements].forEach((el) => {
        if (el.name) data[el.name] = el.value;
      });
      const ref = storeEnquiry(form.dataset.simpleForm, data);
      form.classList.add("hidden");
      const box = form.parentElement.querySelector(".success-box");
      if (box) {
        box.classList.add("show");
        const slot = box.querySelector("[data-ref]");
        if (slot) slot.textContent = ref;
      }
    });
  });

  const applyForm = document.querySelector("#apply-form");
  if (applyForm) {
    const steps = [...applyForm.querySelectorAll("[data-step]")];
    const dots = [...document.querySelectorAll("[data-goto]")];
    let current = 0;
    const groups = [
      ["name", "email", "phone", "state"],
      ["home", "yard", "pets", "children"],
      ["dog", "why", "alone"]
    ];

    function show(index) {
      current = index;
      steps.forEach((step, i) => step.classList.toggle("hidden", i !== index));
      dots.forEach((dot, i) => dot.setAttribute("aria-current", i === index ? "step" : "false"));
    }

    dots.forEach((dot) => {
      dot.addEventListener("click", () => {
        const target = Number(dot.dataset.goto);
        if (target < current) show(target);
      });
    });

    applyForm.addEventListener("click", (event) => {
      const next = event.target.closest("[data-next]");
      const prev = event.target.closest("[data-prev]");
      if (next) {
        event.preventDefault();
        if (requireFields(applyForm, groups[current])) show(current + 1);
      }
      if (prev) {
        event.preventDefault();
        show(current - 1);
      }
    });

    applyForm.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!requireFields(applyForm, groups[2])) return;
      const data = {};
      [...applyForm.elements].forEach((el) => { if (el.name) data[el.name] = el.value; });
      const ref = storeEnquiry("adoption", data);
      applyForm.classList.add("hidden");
      document.querySelector(".steps")?.classList.add("hidden");
      const box = document.querySelector("#apply-success");
      if (box) {
        box.classList.add("show");
        const slot = box.querySelector("[data-ref]");
        if (slot) slot.textContent = ref;
        const summary = box.querySelector("[data-summary]");
        if (summary) summary.textContent = `${data.name} · ${data.dog} · ${data.state}`;
      }
    });
    show(0);
  }

  document.querySelectorAll("[data-amount]").forEach((button) => {
    button.addEventListener("click", () => {
      const input = document.querySelector("#donate-amount");
      if (!input) return;
      input.value = button.dataset.amount;
      document.querySelectorAll("[data-amount]").forEach((item) => item.setAttribute("aria-pressed", item === button ? "true" : "false"));
    });
  });

  const saved = document.querySelector("#saved-enquiries");
  if (saved) {
    const all = JSON.parse(localStorage.getItem("wattleheart-enquiries") || "[]");
    saved.replaceChildren();
    if (!all.length) {
      const p = document.createElement("p");
      p.textContent = "Nothing saved on this device yet. Send a form and it will appear here.";
      saved.appendChild(p);
    } else {
      all.forEach((item) => {
        const p = document.createElement("p");
        const when = item.at ? new Date(item.at).toLocaleString() : "";
        p.textContent = [item.ref, item.kind, when].filter(Boolean).join(" · ");
        saved.appendChild(p);
      });
    }
  }
})();
