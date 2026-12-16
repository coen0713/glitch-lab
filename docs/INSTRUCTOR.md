# Instructor guide

Open https://coen0713.github.io/glitch-lab/ and press `P` for projector mode. Nothing to install, and no student data leaves the browser.

Everything below starts from the **Examples** menu. To prepare your own demonstration, set it up, choose **File → Copy share link**, and paste the link in your slides.

## Lecture demonstrations

### Why circuits glitch (5 minutes)

1. Open **Classic static-1 hazard**. F = AB' + BC should stay at 1 when B falls with A = C = 1.
2. Ask what F does, then point to the marked dip in the timing diagram.
3. Click the hazard in the list. The two paths from B light up: 3 gate delays through the inverter, 2 without it.
4. Look at the K-map. Cells 5 and 7 are neighbors, but no group holds both.
5. Press **Fix it**. The term AC bridges the two cells, and the before and after waveforms appear side by side.

Good question: the fixed expression is longer. Why is the minimal one not the best one?

### When real gates hide a glitch (3 minutes)

1. Open **Glitch removed by a slow gate**. No glitch shows.
2. Switch from **Inertial** to **Transport**. The glitch was produced, but the slow OR gate swallowed it.

A pulse must be shorter than the gate's delay to disappear. With every delay at 1, both models look the same.

### Don't-cares (4 minutes)

Open **4-variable K-map with don't-cares** and press **Step through the grouping**. Click an X cell to turn it into a 0 and watch the answer change. **Show another** switches between equally minimal answers.

### Ripple and synchronous counters (5 minutes)

1. Open **3-bit up/down counter**. All flip-flops change together.
2. Choose **Up** and **Ripple**. Wrong counts appear in red while the change ripples through, for example 3 → 2 → 0 → 4.

### State machine design from start to finish (15 minutes)

1. Open **"101" detector, Moore** and follow the numbered tabs.
2. On **Assign codes**, compare Binary with One-hot. On **Excitation**, switch the flip-flop type. The K-maps and circuit follow.
3. On **Simulate**, press **Play**. The current state lights up, and the table compares the circuit with the diagram in every cycle.
4. Open the Mealy version. It has one state fewer, and its output comes one cycle earlier.

**Machine with equivalent states** is better for the implication table on tab 3.

### Setup, hold and skew (8 minutes)

1. Open **Hold violation from clock skew**.
2. Drag **Clock period**. The hold violation stays, because the period is not part of the hold check.
3. Reduce the skew or raise **Logic, fastest path** to fix it.
4. Make the skew negative and shorten the period to cause a setup violation instead.

Skew here is capture arrival minus launch arrival, so positive skew helps setup and hurts hold. **Check that this matches your textbook**, because some books use the opposite sign.

## Assignments

- **Same problem for everyone:** in **Practice**, press **Copy link to this problem**. The link always produces the same problem.
- **Different problems:** give each student a number and the address `https://coen0713.github.io/glitch-lab/#practice=minimize.NUMBER`. Other kinds are `hazard`, `waveform`, `states`, `excitation` and `timing`.
- **Submissions:** students can hand in a share link or a saved file, and you open their exact work.
- **Verilog:** exported modules come with a testbench for use in a simulator.

Solutions are always one click away and nothing is recorded, so Practice suits homework and review, not graded quizzes.

## How answers are checked

- Any equivalent expression is accepted, in any order or notation. One that is equivalent but not minimal gets its own message with both literal counts.
- "Minimal" means fewest terms first, then fewest literals.
- Numeric answers for frequency are accepted within 1%.

## Limits

| Item                                       | Limit                                  |
| ------------------------------------------ | -------------------------------------- |
| K-map variables                            | 6                                      |
| State machine                              | 16 states, 2 inputs, 2 outputs         |
| Counter                                    | 4 bits                                 |
| Circuit to diagram                         | 4 flip-flops, 3 inputs                 |
| Automatic hazard search in a drawn circuit | 8 inputs, one input changing at a time |
