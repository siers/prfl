# Prfl

- § [Why](#why)
- § [Difference to other schedulers](#difference-to-other-schedulers)
- § [Workflows](#workflows)
  - [Task parametrization without polluting the main list](#task-parametrization-without-polluting-the-main-list)
  - [Putting memorization tasks at the beginning of practice](#putting-memorization-tasks-at-the-beginning-of-practice)
  - [Lowering friction for activation through planning](#lowering-friction-for-activation-through-planning)
  - [Shrinking parameter space by zipping](#shrinking-parameter-space-by-zipping-element-by-element-combination-of-lists)
  - [Dividing tasks into N groups](#dividing-tasks-into-n-groups)
  - [Quotas](#quotas)
  - [Feedback cycle](#feedback-cycle)
- § [Inspiration](#inspiration)
- § [Screenshot](#screenshot)
- § [Further LLM generated documentation](#further-llm-generated-documentation)
- § [Demos](#demos)
- § [License](#license)

---

A musical practice list generator with a timer and metronome built in.

Live at [raitis.veinbahs.lv/perflab](https://raitis.veinbahs.lv/perflab?load=demo).

`?load=<name>` loads a Drive file by name. `?session=<key>` opens a saved session, by its name in 🗂️ sessions,
and then follows the active session as you switch; without it the URL stays as it is.

Offers hierarchical timers for items and their subdecks (parametrizations or real subdecks). Current item's timers can be also restarted or subtracted from the total.

Practice list's main job is to allocate work to specific tasks, so it is also partly a scheduler.
There is a weighted random picker implementation based on review dates and a jitter reorder available.
However, there are many possible workflows for working on building muscle memory and automation
of this process works in conjunction with careful observation, and personal priority lists.

Since practice lists benefit from generated content and
the space of parameters to play around with (think keys, but it can be any measurement) often benefits from generation,
this tool has a DSL that allows to execute javascript.

Additionally, a tool such as this provides fast feedback cycles for prototyping new exercises.

## Why

Practicing well means controlling *what* you practice (randomized vs. blocked
repetition) and *when* you come back to it (spaced repetition — tracking which
items you've reviewed and which you haven't).

Controlling what you practice works better, if you do it in written form, separately and up-front,
reducing the amount of context switching required in practice.

Having a programmable practice list helps maintain priorities, because they're easier to asses when you see them on paper.
On top of that, it allows traversing any musical text in a non-linear fashion without the overhead of keeping a pen and paper index of the visited spots.

Randomized practice in this way is likely to improve the quality of preparing new material,
because encountering new problems in different orders brings new insights and prevents plateaus.

This project unifies following such a practice list with the timers and computed parameters,
so you're not juggling a metronome app, a timer, and a notes file separately.

## Difference to other schedulers

The difference between this and Anki is that Anki schedules content for a longer term. This is meant more for actionable task lists for shorter time spans and shorter feedback cycles.

It could be possible that setting the retention to a very high one it, you could have something similar to this tool, but you're still lacking the task DSL, the hierarchical timers, parametrization UI.

I don't know where to find the testimonials about other people's workflows and the lessons from their experiences.
I do suspect that once you've covered the techniques and have been observing the scheduling problems for long enough, you could go a long way with pen and paper. I have no idea.

## Workflows

### Task parametrization without polluting the main list

The app offers folders, where the parametrizations can be seen, when needed.
The parametrizations can also spawn a subdeck, letting you go through every combination with its own task list (which means you can drop a task to the end of the list, if you need to.)
The subtask lists generated from parameters are scheduled by their last review dates. Each subtask is spawned as a sort of an ad-hoc flashcard.

### Putting memorization tasks at the beginning of practice

Having two tasks per piece of music seems to work well. Put a "Piece1" at the beginning of the practice list in the priority task block,
put a "Piece" in the regular, rotation-scheduled list with all the subtasks containing randomized starting points and problem spots.

### Lowering friction for activation through planning

If there is a task that's too complex or seems too daunting, writing practice lists through a program like this is helpful twofold: 1. if you're used
to doing the tasks from the list, it's easier to start working on a task, because the list is the activator,
over time it doesn't matter what the actual task say as long as it's a good task. 2. if you write actionable task descriptions, you're required to break down the categories in your own mind
and if the task is not actionable, you can keep dissecting the task and reformulating it outside practice hours to figure out what's the problem.

Examples:
* practicing altered scales in all keys (very daunting task at first, 12 keys to keep track of)
* finding all the possible general schemas for traversing scales on violin and remixing the oorder

### Shrinking parameter space by zipping (element-by-element combination of lists)

There is a util called "zipLongest" and "zipLongestShuf" to combine lists of different sizes without losing information. The output is as long as the longest list.
Basically, since humans learn generalizations quite well, you sometimes don't need to explore the whole of the space of combinations.

### Dividing tasks into N groups

There is a `divide` that separates a list into N groups of as equal size as possible:

```
divide([1, 2, 3, 4], 3) --> [[1], [2, 3], [4]]
divide([1, 2], 5)       --> [[], [1], [], [2], []]
```

This assumes a lot of up-front planning and might not always be useful unless the tasks are quite small. It's used for FretSearch to split up the fingerboard into 4x4 chunks (each chunk possibly differing by 1 in length) to make for a more engaging exercise.

### Quotas

```
RhythmicalChains [`10m/2weeks`]quota
PianoScales [`15m/2weeks`]quota
```

Since every review is stored, it's possible to limit their appearance to some specific amount per period. For periodic tasks where you're aiming for precision increments over longer time spans, this is very useful.

### Feedback cycle

The list should match up with how well you're doing. Once you have gotten the base layer of a task down (it's clean at tempo a few reviews in a row, or it's getting boring), you have to start paying more attention to form or strengthen the base task with additional simultaneous difficulties, more difficult tasks in-between or not practicing it on purpose for a while (coming back to it later shows whether it actually stuck). Writing tasks that use a base principle of a previous task for the next task is useful. This is similar to writing good flashcards.

## Inspiration

- Richard A. Schmidt, Timothy D. Lee, Carolyn Winstein, Gabriele Wulf, Howard Zelaznik — *Motor Learning and Performance: From Principles to Application*, 3rd edition
- Molly Gebrian — *Learn Faster, Perform Better*

## Screenshot

<p align="center"><img src="screenshot.png" alt="Screenshot" width="600"></p>

## Further LLM generated documentation

- [ToneLib API](ToneLib.md) — the music-theory core: notes, keys, intervals, transposition.
- [Randomize](Randomize.md) — the practice-list program: the `.rndl` language, timers, reviewing, tags, and the `next` programme.

## Demos

`exercises/demo.rndl`: source of a curated list of tasks

`exercises/full.rndl`: sporadically updated document with a full session (you can do about half of it per day, some of it is supposed to be skipped)

## License

Copyright 2026 Raitis Veinbahs.

Licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE.md): you may
use, modify and share this for any noncommercial purpose — personal study,
hobby projects, teaching and research at noncommercial institutions. Commercial
use requires a separate license; open an issue or get in touch.
