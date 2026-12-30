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
function characterImage(avatar) {
  const c = CHARACTERS[avatar];
  if (!c) return "";
  return `<span class="character-image" style="--character-color:${c.color}" title="${c.name}"><span aria-hidden="true">${c.emoji}</span><img src="${c.image}" alt="" onerror="this.remove()"></span>`;
}
function characterColor(avatar) {
  return CHARACTERS[avatar]?.color || "#83cfff";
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
