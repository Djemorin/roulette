// Base Supabase (projet "Roulette") : la table spins est la source de vérité
const SUPABASE_URL = "https://eyecoxpjvyloangqdjxa.supabase.co";
const SUPABASE_KEY = "sb_publishable_AFGg1-JjOwpWbPMS1J1YEQ_KS7iW-Iv";
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

// Les événements et les mises sont calculés par engine.js (chargé avant)

let spins = []; // { id, number } triés par id, tels qu'en base
let numbers = []; // les numéros des tirages, dans l'ordre
let stakes = computeStakes(null); // mises du prochain tirage, numéros 0 à 36
let editMode = false;
let adding = false;

const resultsContainer = document.getElementById("results-container");
const stakesPanel = document.getElementById("stakes");
const numberInput = document.getElementById("numberInput");
const addButton = document.getElementById("addButton");
const editButton = document.getElementById("editButton");
const clearButton = document.getElementById("clearButton");

// Zones du tapis (colonne = 1-12 / 13-24 / 25-36, ligne = 1-4-7… /
// 2-5-8… / 3-6-9…) et secteurs des tiers. Le 0 est dans la colonne 1, la
// ligne 1 et les secteurs 0/14 et 2/7.
function getZones(num) {
  return {
    column: `colonne-${familyValue("column", num) + 1}`,
    line: `ligne-${familyValue("line", num) + 1}`,
    tiers1: TIERS_1[familyValue("tiers1", num)],
    tiers2: TIERS_2[familyValue("tiers2", num)],
  };
}

// Rejoue tous les tirages dans le moteur : seules comptent les mises du
// prochain tirage
function rebuild() {
  numbers = spins.map((spin) => spin.number);
  const steps = runEngine(numbers);
  stakes = computeStakes(steps[steps.length - 1] || null);
}

// scrollMode : "bottom" (défilement doux vers le dernier tirage),
// "instant" (saut direct vers le dernier tirage) ou "keep" (position conservée)
function updateDisplay(scrollMode = "bottom") {
  const previousScroll = resultsContainer.scrollTop;

  resultsContainer.innerHTML = numbers
    .map((n, index) => {
      const zones = getZones(n);
      return `<div class="number-row" data-index="${index}">
          <span class="number">${n}</span>
          <span class="info-box ${zones.column}"></span>
          <span class="info-box ${zones.line}"></span>
          <span class="info-box tiers ${zones.tiers1.cls}">${zones.tiers1.label}</span>
          <span class="info-box tiers ${zones.tiers2.cls}">${zones.tiers2.label}</span>
        </div>`;
    })
    .join("");

  if (scrollMode === "keep") {
    resultsContainer.scrollTo({ top: previousScroll, behavior: "instant" });
  } else {
    resultsContainer.scrollTo({
      top: resultsContainer.scrollHeight,
      behavior: scrollMode === "instant" ? "instant" : "smooth",
    });
  }

  updateStakes();
}

// Les 37 numéros en ordre croissant, avec le nombre de mises à jouer
function updateStakes() {
  stakesPanel.innerHTML = stakes
    .map(
      (count, n) =>
        `<div class="stake-row${count > 0 ? " active" : ""}">
          <span class="stake-number">${n}</span>
          <span class="stake-count">${count}</span>
        </div>`
    )
    .join("");
}

// Renvoie le numéro saisi, ou null s'il n'est pas un entier de 0 à 36
function parseSpin(rawValue) {
  const trimmed = String(rawValue).trim();
  const number = Number(trimmed);
  // Number("") vaut 0 : le champ vide doit être rejeté explicitement
  if (trimmed !== "" && Number.isInteger(number) && number >= 0 && number <= 36) {
    return number;
  }
  return null;
}

// Supabase renvoie au plus 1000 lignes par requête : lecture par paquets
async function fetchAllSpins() {
  const PAGE_SIZE = 1000;
  const all = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await db
      .from("spins")
      .select("id, number")
      .order("id")
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    all.push(...data);
    if (data.length < PAGE_SIZE) return all;
  }
}

async function reload(scrollMode = "bottom") {
  try {
    spins = await fetchAllSpins();
  } catch (error) {
    console.error(error);
    if (numbers.length === 0) {
      resultsContainer.innerHTML = `<p class="status-message">Connexion à la base impossible.</p>`;
    }
    return;
  }
  rebuild();
  updateDisplay(scrollMode);
}

async function addNumber() {
  if (editMode || adding) return;

  const number = parseSpin(numberInput.value);
  if (number === null) {
    alert("Veuillez entrer un numéro entre 0 et 36");
    return;
  }

  adding = true;
  addButton.disabled = true;
  const { data, error } = await db
    .from("spins")
    .insert({ number })
    .select("id, number")
    .single();
  adding = false;
  addButton.disabled = false;

  if (error) {
    console.error(error);
    alert("Erreur d'enregistrement : le tirage n'a pas été ajouté.");
    return;
  }

  numberInput.value = "";
  // La synchro en direct a pu recharger la liste entre-temps
  if (!spins.some((spin) => spin.id === data.id)) {
    spins.push(data);
    spins.sort((a, b) => a.id - b.id);
  }
  rebuild();
  updateDisplay("bottom");
}

// --- Mode édition : modifier ou supprimer n'importe quel tirage ---

function setEditMode(on) {
  editMode = on;
  document.body.classList.toggle("edit-mode", on);
  numberInput.disabled = on;
  numberInput.value = "";
  numberInput.placeholder = on
    ? "Touchez un tirage à modifier"
    : "Entrez un numéro";
  addButton.hidden = on;
  clearButton.hidden = !on;
}

async function editSpin(index) {
  const spin = spins[index];
  if (!spin) return;

  const answer = prompt(
    `Tirage n°${index + 1} : ${spin.number}\n\n` +
      "Nouveau numéro (0 à 36), ou laisser vide pour le supprimer :",
    String(spin.number)
  );
  if (answer === null) return; // Annulé : on reste en mode édition

  let error = null;
  if (answer.trim() === "") {
    if (!confirm(`Supprimer le tirage n°${index + 1} (${spin.number}) ?`)) {
      return;
    }
    ({ error } = await db.from("spins").delete().eq("id", spin.id));
  } else {
    const number = parseSpin(answer);
    if (number === null) {
      alert("Veuillez entrer un numéro entre 0 et 36");
      return;
    }
    if (number === spin.number) {
      setEditMode(false);
      return;
    }
    ({ error } = await db.from("spins").update({ number }).eq("id", spin.id));
  }

  if (error) {
    console.error(error);
    alert("Erreur d'enregistrement : la modification n'a pas été faite.");
    return;
  }
  setEditMode(false);
  await reload("keep");
}

async function clearAllSpins() {
  if (!confirm("Effacer TOUS les tirages ?")) return;
  if (!confirm("Confirmer : tous les tirages seront définitivement effacés.")) {
    return;
  }

  // Supabase refuse un delete sans filtre : id >= 0 couvre toutes les lignes
  const { error } = await db.from("spins").delete().gte("id", 0);
  if (error) {
    console.error(error);
    alert("Erreur : les tirages n'ont pas été effacés.");
    return;
  }
  setEditMode(false);
  await reload("bottom");
}

// Event Listeners
numberInput.addEventListener("keypress", (event) => {
  if (event.key === "Enter") addNumber();
});
addButton.addEventListener("click", addNumber);
editButton.addEventListener("click", () => setEditMode(!editMode));
clearButton.addEventListener("click", clearAllSpins);

resultsContainer.addEventListener("click", (event) => {
  if (!editMode) return;
  const row = event.target.closest(".number-row");
  if (row) editSpin(Number(row.dataset.index));
});

// Synchronisation entre appareils : tout changement en base recharge la liste
let reloadTimer = null;
function scheduleReload() {
  clearTimeout(reloadTimer);
  reloadTimer = setTimeout(() => reload(editMode ? "keep" : "bottom"), 200);
}

db.channel("spins-changes")
  .on(
    "postgres_changes",
    { event: "*", schema: "public", table: "spins" },
    scheduleReload
  )
  .subscribe();

// Au retour sur l'app (téléphone sorti de veille), la connexion en direct
// a pu être coupée : on recharge pour rattraper les tirages manqués
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) scheduleReload();
});

// Chargement initial : directement sur les derniers tirages
updateStakes();
resultsContainer.innerHTML = `<p class="status-message">Chargement…</p>`;
reload("instant");
