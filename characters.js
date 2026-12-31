// Existing avatar values remain compatible with players already using the controller.
const CHARACTERS = {
  "🦊": { name: "Frankie the Hot Dog", short: "Frankie", emoji: "🌭", color: "#ffba55", image: "./assets/characters/frankie.png" },
  "🐼": { name: "Cosmo the Astronaut", short: "Cosmo", emoji: "🧑‍🚀", color: "#7ceaff", image: "./assets/characters/cosmo.png" },
  "🦁": { name: "Roxie the Goth", short: "Roxie", emoji: "🦇", color: "#c897ff", image: "./assets/characters/roxie.png" },
  "🐸": { name: "Disco Dave", short: "Dave", emoji: "🪩", color: "#ff8ed4", image: "./assets/characters/dave.png" },
  "🐙": { name: "Doc Fizz", short: "Doc Fizz", emoji: "🧪", color: "#d3a6ff", image: "./assets/characters/doc-fizz.png" },
  "🦄": { name: "Spike the Cactus", short: "Spike", emoji: "🌵", color: "#94ed79", image: "./assets/characters/spike.png" },
  "🤠": { name: "Calamity Jane", short: "Jane", emoji: "🤠", color: "#efa862", image: "./assets/characters/jane.png" },
  "🤖": { name: "Sir Clank", short: "Clank", emoji: "🤖", color: "#83cfff", image: "./assets/characters/clank.png" }
};
// Labels are covered by the editable category name on both screens.
const DOOR_ARTWORK = {
  horses: { name: "horses", image: "./assets/doors/door-1.png" },
  mushrooms: { name: "animals", image: "./assets/doors/door-2.png" },
  movies: { name: "movies", image: "./assets/doors/door-3.png" },
  sports: { name: "sports", image: "./assets/doors/door-4.png" }
};
function doorArtworks(doors) {
  const assigned = doors.map(door => DOOR_ARTWORK[door.key]?.image || "");
  const remaining = Object.values(DOOR_ARTWORK).map(art => art.image).filter(image => !assigned.includes(image));
  return assigned.map(image => image || remaining.shift() || "");
}
function characterImage(avatar) {
  const c = CHARACTERS[avatar];
  if (!c) return "";
  return `<span class="character-image" style="--character-color:${c.color}" title="${c.name}"><span class="character-fallback" aria-hidden="true" hidden>${c.short.charAt(0)}</span><img src="${c.image}" alt="" onerror="this.previousElementSibling.hidden=false;this.remove()"></span>`;
}
function characterColor(avatar) {
  return CHARACTERS[avatar]?.color || "#83cfff";
}
function awardsMarkup(awards) {
  return awards.map(award => `<article class="award-card"><h3>${escapeHTML(award.title)}</h3><div class="award-winners">${award.winners.map(player =>
    `<span class="award-player">${characterImage(player.avatar)}<span>${escapeHTML(player.name)}</span></span>`).join("")}</div><p>${escapeHTML(award.result)}</p></article>`).join("");
}
const characterGrid = document.getElementById("characterGrid");
const avatarSelect = document.getElementById("avatarInput");
if (characterGrid && avatarSelect) {
  characterGrid.innerHTML = Object.entries(CHARACTERS).map(([value, c]) =>
    `<button type="button" class="character-choice" style="--character-color:${c.color}" data-avatar="${value}" aria-label="${c.name}" aria-pressed="false">${characterImage(value)}<small>${c.short}</small></button>`).join("");
  function updateCharacterChoice() {
    characterGrid.querySelectorAll(".character-choice").forEach(button => {
      button.setAttribute("aria-pressed", String(button.dataset.avatar === avatarSelect.value));
    });
  }
  characterGrid.addEventListener("click", event => {
    const button = event.target.closest(".character-choice");
    if (!button) return;
    avatarSelect.value = button.dataset.avatar;
    updateCharacterChoice();
  });
  avatarSelect.addEventListener("change", updateCharacterChoice);
  updateCharacterChoice();
}
