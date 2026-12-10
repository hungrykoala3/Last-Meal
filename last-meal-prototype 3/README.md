# Last Meal: prototype kit

The two parts to build before the interface:

1. **`planner.js`**: an action-plan generator that runs inside the browser.
2. **`index.html` + `sketch.js`**: screens 8 and 9, where goals sit on your fingertips (ml5 handPose).

There is also:
- **`train.html`**: records your hand poses and trains the finger-touch classifier.
- **`planner-test.html`**: tests the plan generator on its own.
- **`intro.js`**: the opening scene.
- **`lifeTable.js`**: the life-expectancy data behind the sentence length.
- **`handFeatures.js`**: prepares hand points for the classifier.
- **`finetune/`**: everything for fine-tuning the language model (see below).

## Run it

The camera only works on `localhost` or `https`. Double-clicking `index.html` won't work.

- **VS Code:** install the Live Server extension, right-click `index.html`, then choose "Open with Live Server".
- **Terminal:** in this folder, run `python3 -m http.server 8000` and open http://localhost:8000.
- **p5.js Web Editor:** upload all five files, then click Play. The Web Editor serves over https.

Use Chrome or Edge, because the AI model needs WebGPU. The first run downloads the hand model (a few MB) and the language model (about 1.2 GB, or 0.5 GB for the small one). After that, the browser cache serves the language model, so **load it once on the demo laptop the day before you present**.

## Opening (`intro.js`)

The game opens on a building at night, with someone in every lit window. The view drifts, then zooms into one window: a person alone at a table. It cuts to their point of view: an empty chair across, a covered plate, and the title LAST MEAL. The cover lifts to show an empty plate, then "Click to sit down" opens the questionnaire. A click or key press skips ahead. Timings are in `INTRO` at the top of the file. Everything is drawn in code, so no image files are needed. It is an original building in the spirit of your reference, not a copy of that artist's illustration.

## Screens 8–9 (`sketch.js`)

- **Setup:** the player types up to 8 goals, an optional habit and a birthday. Before the camera starts, a small embedding model checks whether any two goals mean nearly the same thing (for example, "become a UX designer" and "work as a product designer"). If they do, the player picks which wording is theirs or keeps both. The cut-off is `overlap` in `CFG` (0.65). Check it against real goals with the "Find overlaps" button on `planner-test.html`. If that model can't load, the check is skipped.
- **One player at a time:** press **R** after a player finishes. It erases their goals, habit, birthday and plans, but keeps the camera and models loaded, so the next player doesn't wait. "Fill sample goals" is for your own testing.
- Each goal sits on one fingertip. Its label starts at the tip and runs outward along the finger, turning as the finger moves, so neighbouring goals never cover each other. Long goals end in "…" until touched, then show in full. If you prefer horizontal labels like your reference video, set `labelMode: 'flat'` in `CFG`. Flat labels can overlap when the fingers are close together, so they work best with short goals. Four goals or fewer fit on one hand; five to eight need both hands.
- Touch a fingertip with your thumb, and the thumb shows the goal's text for that round:
  - Round 1: the concrete rewrite.
  - Later rounds: the next step.
  - Final round: the one action to do this week.
- Hold the touch for `holdSeconds` to keep a goal. Each round you keep about half, and the rest burn.
- If the round clock runs out, the game keeps the goals you touched longest. It treats that as your choice.
- The last goal ends on one finger. If you typed a habit, a habit round comes next. Then the end screen appears, with a date 7 days out.
- Keys:
  - **1–8** simulate a touch, so you can test without hands or keep a backup during the demo.
  - **D** shows tracking numbers.
  - **R** clears everything for the next player.
  - **S** saves a PNG.

### Tune with real hands (press D)

Debug mode prints the thumb-to-fingertip distance divided by palm length. Watch the numbers while you pinch each finger, then set these values in `CFG` at the top of `sketch.js`:

| Setting | Default | What to look for |
|---|---|---|
| `pinchEnter` | 0.30 | Just above your typical touching value. The pinky usually reads higher. |
| `pinchExit` | 0.45 | Higher than `pinchEnter`, so a hold doesn't flicker. |
| `labelWidth` | 210 | The longest a fingertip label gets before "…". |
| `holdSeconds` | 3 | Your sketch says 10. Test 3, 5 and 10 with classmates. |
| `roundSeconds` | 45 | Set it to 0 to remove the clock. |
| `graceMs` | 350 | Raise it if holds break when tracking drops a frame. |

## Fine-tune the language model (`finetune/`)

You fine-tune Qwen2.5-1.5B-Instruct on action plans written by people, then run the result on the demo laptop with **Ollama**. Ollama is a free app that runs language models locally, so nothing a player types leaves the laptop.

| File | What it's for |
|---|---|
| `finetune/collect.html` | Write training examples, with live checks. Saves in the browser. Merge classmates' backups, then export `train.jsonl` and `test_goals.json`. |
| `finetune/LastMeal_finetune.ipynb` | Open in Google Colab (File → Upload notebook) with a T4 GPU. It checks the data, writes "before" plans, trains with LoRA, writes "after" plans, scores both, exports to Ollama, tests it, and saves to Drive. |
| `finetune/compare.html` | Load `comparison.json` from the notebook. Classmates vote blind between the original model and yours. It shows win rates and a sign test. |

**Run 1, the pipeline test (today):** write 10–20 examples and 3 test goals yourself, then run the whole notebook. Install Ollama on your laptop and run `ollama create lastmeal -f Modelfile` inside the downloaded `ollama_model` folder. Pick "My fine-tuned model" in the game and check that a plan appears. The plans will be poor at this size. The point is to prove every step works before anyone spends hours writing data.

**Run 2, the real one:** about 150 examples from several writers, balanced across the categories `collect.html` tracks, plus about 25 test goals written by someone else.

**Rules that keep it honest:**
- Write examples yourselves, not with an AI chatbot. The goal is human-written data, and some AI providers' terms forbid using their output to train models.
- Test goals must never appear in training. Both `collect.html` and the notebook check this.
- Report the comparison as it comes out. If the fine-tuned model doesn't beat the original, that's a valid result, and the game keeps working either way.

**In the game:** "My fine-tuned model (Ollama on this laptop)" is the first option on the setup screen. If Ollama isn't running, or has no model called `lastmeal`, the game says so and uses the browser model instead.

**Run the game through Live Server (`127.0.0.1:5500`), not the p5 Web Editor, when using Ollama.** Chrome blocks web pages on the internet from reaching programs on your computer. A page served from your own computer is allowed. Ollama accepts local pages by default. If you still see a CORS error, set `OLLAMA_ORIGINS=http://127.0.0.1:5500` and restart Ollama.

## Train your own finger-touch classifier (`train.html`)

This is the part of the project where you train a model yourself. ml5 handPose (pre-trained) finds 21 points on the hand. Your classifier, trained in the browser with `ml5.neuralNetwork`, learns which finger the thumb is touching from those points.

**The network (ml5's default for classification):**

```
42 inputs  ──►  16 hidden units (ReLU)  ──►  5 outputs (softmax)
(hand shape)                                  none · index · middle · ring · pinky
```

**The 42 inputs** come from `handFeatures.js`, which the trainer and the game share:
- The hand is moved so the wrist sits at (0, 0), scaled by palm length, rotated upright, and mirrored so left and right hands look alike. The model then only has to learn finger shape, not where the hand is on screen.
- That leaves x and y for 19 points (38 numbers), plus the thumb-to-fingertip distance for 4 fingers (4 numbers).

**Steps:**
1. Open `train.html` with Live Server, just like `index.html`.
2. **Record.** Hold key 0–4 (or the Record button) while making each pose: 0 is none, 1 index, 2 middle, 3 ring, 4 pinky. It records 10 samples a second. Aim for 200 or more per pose. Move while recording: tilt, change distance, switch hands. For "none", include near-misses, like the thumb hovering just off a finger.
3. **Save data** (it downloads `finger-touch-data.json`), so you can add more later with **Load data**.
4. **Train.** 20% of each pose is kept aside, never trained on, and used for the accuracy table. Screenshot the loss curve and the table for your write-up.
5. **Try it live.** Watch whether it confuses ring and pinky, or calls a near-miss a touch. If it does, record more of that case and train again.
6. **Save model.** It downloads `model.json`, `model_meta.json` and `model.weights.bin`. Chrome may ask to allow multiple downloads. Put the three files in a folder named `model` next to `index.html`.

**In the game:** if `model/` exists, the game uses your classifier, and the bottom line says "touch: your trained classifier". A touch counts when the hand's predicted finger matches the goal's finger with at least `minConfidence` (0.75). Without the folder, the game uses the distance rules. Press **D** to see each hand's live prediction.

**Getting more variety:** ask two or three classmates to record too. Different hands make the model generalise better. Note how many people and samples you used, since your course asks where a model's training data came from.

## Plan generator (`planner.js`)

- **Model:** Qwen2.5-1.5B-Instruct (or 0.5B) through Transformers.js 4.3.2 on WebGPU. There is no server and no API key, so the player's goals never leave the laptop.
- **Output for each goal:**
  - `concrete`: the goal made measurable.
  - 3 `steps`.
  - `this_week`: one action in the form "On <day/time>, I will …" (an if-then plan).
- **If the output is bad:** the generator retries once. If the JSON is still broken or vague, a keyword template answers instead, and the game never waits on the model.
- **Overlapping goals:** `Planner.duplicates(goals)` uses sentence embeddings (all-MiniLM-L6-v2, about 23 MB) in place of Word2Vec. It returns pairs of goals that mean nearly the same thing. Word2Vec isn't in ml5.js 1.x, and it only handles single words, not phrases like "own a house".
- **Privacy:** `Planner.clearCache()` runs between players, so no one's plans carry over to the next player.

## Which parts use ml5

ml5.js runs the hand tracking (`ml5.handPose`), which is the interaction at the center of the game. ml5.js 1.x has no text-generation or word-similarity model; I checked the package's list of models. So the plan writer and the overlap check use Transformers.js, which is the same kind of in-browser library and also needs no server. You could say this in your write-up: "ml5 handPose for interaction, Transformers.js for language, because ml5 1.x dropped its text models." 
- **Timing:** generate the plans while the intro screens play, roughly 1–5 s per goal on a recent laptop. Don't make the player wait for them on screen 8.


## Life grid and time conversion (`lifegrid.js`)

After the questionnaire, before the countdown, the player sees their life as dots: **1 dot = 1 year, 1 row = 10 years**, with `lifespan: 90` set in `CFG`.
- The grey dots appear one by one, then the years already lived fill yellow, one by one, and the current year pulses.
- "NAME, YOU'VE GOT N YEARS LEFT IN YOUR LIFE" fades in, holds, then fades out, and the screen fades into the countdown. The timings are in `GRID` at the top of the file.
- A click or key press skips ahead. The camera and AI models keep loading in the background, so the player waits less afterwards.

**Days of freedom = 90 − whole years lived.** That's the number of grey dots, so the grid and the countdown always agree. For example, someone aged 23 sees 67 grey dots and reports in 67 days. Someone aged 90 or older gets one day and a different line.

This replaced the Social Security life-table number used before. 90 is a deliberate design choice, roughly 12 years more than the average US remaining life expectancy, so say so in your write-up. `lifeTable.js` is still used to work out exact age from the birthday, and still holds the Social Security data (2023 period table) if you want to cite it.

## The phone call (`call.js`)

After the life grid's sentence fades, a call notification slides into the top-right corner, while the player's life grid stays on screen behind it. It shows a default person icon, **Unknown Number** and "Audio call".
- **Decline:** the banner slides away, then comes back ringing with "1 missed". The game can't continue until the player picks up.
- **Accept:** the banner becomes an ongoing call, with a timer and a green ring that pulses with the voice. Your recording (`sounds/message.mp3`) plays. Then the banner shows "Call ended", slides out, and the screen fades into the countdown.

**The voice:** put one recording in `sounds/` as `message.mp3`, `.m4a` or `.wav`. Every player hears the same file.
- Read `CFG.voiceLine` (top of `sketch.js`) word for word, because the captions show that text.
- The line has no number in it, because it's the same file for everyone. The player's number appears on screen as the countdown starts.
- Until the file exists, the browser's built-in voice reads `CFG.callFallbackLine`, which does include the player's number.

**Ringtone:** an original two-burst ring made in code. To use your own sound, add `sounds/ringtone.mp3`, but only a sound you have the rights to. Apple's iPhone ringtones are copyrighted.

**Controls:** click Accept or Decline. Enter also accepts, and Esc declines.

## The last screen: the menu (`images/menu.png`)

After the player commits to their last goal (and habit), the menu card drops from the top, overshoots slightly, swings and settles. Then each course fills in under its heading:

| Course | What it shows |
|---|---|
| Appetizer | The first small bite: this week's action and its due date |
| Entree | The next step |
| Main | The goal itself, the player's last meal, in mustard |
| Dessert | The habit plan, or another step if no habit was entered |
| On the house | "Now you know what to do." under the card's printed line |

The text shrinks to fit each section's space. Timings and positions are in `MENU` in `sketch.js`. If `images/menu.png` is missing, the old plain end screen appears instead.
