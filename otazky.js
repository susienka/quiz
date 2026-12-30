// otazky.js
// Upravuj otázky priamo tu! correct: 0 = A, 1 = B, 2 = C, 3 = D
const QUESTIONS = [
  {
    q: "In Germany, what legendary 1963 black-and-white comedy sketch do people religiously watch every New Year's Eve?",
    options: ["Mr. Bean", "Dinner for One", "The Office", "Tom & Jerry"],
    correct: 1
  },
  {
    q: "What is the famous catchphrase from 'Dinner for One'?",
    options: ["Hold my beer!", "Same procedure as every year, James!", "Let's get this party started!", "Is it midnight yet?"],
    correct: 1
  },
  {
    q: "How do Germans greet each other just before New Year's Eve?",
    options: ["Guten Rutsch!", "Gute Nacht!", "Happy Tax Season!", "Viel Pfand!"],
    correct: 0
  },
  {
    q: "What does 'Guten Rutsch' literally translate to in English?",
    options: ["Good hangover", "Good slide (into the new year)", "Good sausage", "Good firework"],
    correct: 1
  },
  {
    q: "In Germany, what happens on New Year's Eve at exactly 23:55?",
    options: ["Everyone goes to sleep", "Supermarkets reopen", "People start nervously watching the clock for countdown", "The Autobahn gets a speed limit"],
    correct: 2
  },
  {
    q: "What is the traditional German New Year's Eve meal where everyone cooks tiny pans of melted cheese?",
    options: ["Döner Kebab", "Raclette", "Currywurst", "Pretzel soup"],
    correct: 1
  },
  {
    q: "What happens if you accidentally put a 'Pfandflasche' (deposit bottle) in the normal trash in Germany?",
    options: ["Nothing", "You get a medal", "A German somewhere cries softly", "You get deported"],
    correct: 2
  },
  {
    q: "What is the traditional German New Year's pastry often filled with jam (and sometimes secretly mustard as a prank)?",
    options: ["Croissant", "Berliner / Krapfen", "Apfelstrudel", "Waffle"],
    correct: 1
  },
  {
    q: "What is the main reason Germans buy €200 worth of fireworks on December 29th?",
    options: ["To scare away bad spirits (and sleep)", "To heat up the backyard", "For science experiments", "Because it's illegal to just buy bread"],
    correct: 0
  },
  {
    q: "Which of these is the MOST accurate German New Year's resolution?",
    options: ["Be spontaneous", "Finally sort the recycling even faster", "Ignore traffic lights", "Start liking small talk"],
    correct: 1
  },
  {
    q: "What happens in Germany on January 1st if you want to go grocery shopping?",
    options: ["Big New Year discounts!", "Everything is open 24/7", "Everything is closed like a zombie apocalypse", "Only bakeries sell fireworks"],
    correct: 2
  },
  {
    q: "What is 'Bleigießen' (now replaced by 'Wachsgießen') that Germans do on Silvester?",
    options: ["Drinking warm beer", "Melting wax in water to predict the future", "Racing shopping carts", "Singing at the window"],
    correct: 1
  },
  {
    q: "If a German asks 'Wie geht's?' on New Year's morning, what is the safest honest answer?",
    options: ["I need water and Ibuprofen", "Fantastic, let's run a marathon!", "Let me tell you my whole life story", "Yes"],
    correct: 0
  },
  {
    q: "What is the unwritten rule about sparkling wine (Sekt) in Germany at midnight?",
    options: ["Never open it indoors", "Wait until January 2nd", "The cork must hit the ceiling or someone's lamp", "Drink it with a fork"],
    correct: 2
  },
  {
    q: "In Germany, what do you call December 31st?",
    options: ["New Year's Day", "Silvester", "Stallone Day", "Feuerwerktag"],
    correct: 1
  },
  {
    q: "Why do Germans say 'Prost Neujahr!' at midnight?",
    options: ["Because they forgot English", "It means 'Cheers to the New Year!'", "It's a warning about fireworks", "It means 'Pass the Raclette'"],
    correct: 1
  },
  {
    q: "What is the #1 danger on German streets at 00:10 on January 1st?",
    options: ["Polar bears", "Drunk uncles lighting rockets horizontally", "Bicycles", "Parking tickets"],
    correct: 1
  },
  {
    q: "When Germans say 'Ich trinke heute nur ein Bier' on Silvester, what does it actually mean?",
    options: ["Literally one beer", "They will drink water", "They will definitely lose count by 22:00", "They are driving"],
    correct: 2
  },
  {
    q: "Which animal is considered a traditional lucky charm in Germany for the New Year?",
    options: ["Lucky Pig (Glücksschwein)", "Angry Pigeon", "Squirrel", "Goldfish"],
    correct: 0
  },
  {
    q: "What is 'Kater' in German, which many people experience on January 1st?",
    options: ["A firework", "A hangover (literally: a male cat)", "A type of cheese", "A midnight kiss"],
    correct: 1
  },
  {
    q: "In Germany, what happens to the city air at 00:05 on January 1st?",
    options: ["It smells like roses", "It turns into Silent Hill fog from fireworks", "It starts snowing champagne", "Nothing changes"],
    correct: 1
  },
  {
    q: "What is the most realistic goal for January 1st afternoon?",
    options: ["Go to the gym", "Learn 3 new languages", "Move from the bed to the sofa", "Clean the entire house"],
    correct: 2
  },
  {
    q: "If someone hands you a Berliner on New Year's Eve in Germany, why should you bite it carefully?",
    options: ["It might be super hot", "It could be secretly filled with mustard", "It might explode", "It has a Euro coin inside"],
    correct: 1
  },
  {
    q: "In German culture, what happens if you make loud noise on January 1st afternoon during 'Ruhezeit'?",
    options: ["Neighbors join the party", "Neighbors give you free food", "Neighbors stare intensely through the curtains", "You win a prize"],
    correct: 2
  },
  {
    q: "Final question: What is the best way to start 2027?",
    options: ["With good friends, laughs, and zero regrets", "Checking emails at 00:01", "Doing math homework", "Paying taxes early"],
    correct: 0
  }
];
window.QUESTIONS = QUESTIONS;
