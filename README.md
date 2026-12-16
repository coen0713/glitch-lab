# Glitch Lab

An interactive simulator for digital logic, timing and state machines, built for Penn State CMPEN 270. It runs entirely in the browser.

**Open it: https://coen0713.github.io/glitch-lab/**

![Before and after: a static-1 hazard and its fix](docs/images/hazard.png)

## What it covers

| Mode                               | Course topics                                                                                                                                                                           |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Expression & K-map**             | Boolean expressions, truth tables, minterms and maxterms, K-maps for up to 6 variables, don't-cares, prime and essential implicants, minimal SOP and POS, AND-OR and NAND-NAND circuits |
| **Hazards & timing**               | Gate and wire delay, transport and inertial models, waveforms, static-0, static-1 and dynamic hazards, consensus terms, drawing your own circuit                                        |
| **Sequential: Flip-flops**         | D, T, JK and SR flip-flops, edges, preset and clear, characteristic and excitation tables                                                                                               |
| **Sequential: Counters**           | Synchronous and ripple counters, up/down, any modulus, ripple delay and transient counts                                                                                                |
| **Sequential: State machines**     | Moore and Mealy diagrams, state tables, implication tables, state assignment, excitation equations, synthesis, and a check of the circuit against the diagram                           |
| **Sequential: Circuit to diagram** | Analyzing a flip-flop circuit back to equations, a state table and a diagram                                                                                                            |
| **Sequential: Clock timing**       | Setup and hold checks, slack, maximum frequency, clock skew                                                                                                                             |
| **Practice**                       | Six kinds of random problem with instant checking and worked solutions                                                                                                                  |

Other features:

- **Examples** menu with nine ready-made demonstrations.
- **Projector mode** (press `P`): large text, thick lines and fewer panels.
- **File** menu: copy a link to your exact work, save it to a file, or open one.
- **Export** on each diagram: PNG or SVG, plus CSV waveforms and Verilog with a testbench where they apply.

|                                                      |                                                         |
| ---------------------------------------------------- | ------------------------------------------------------- |
| ![K-map with prime implicants](docs/images/kmap.png) | ![State machine simulation](docs/images/fsm.png)        |
| K-map minimization, step by step                     | A synthesized state machine checked against its diagram |

![Hold violation caused by clock skew](docs/images/timing.png)

## Run it

You need [Node.js](https://nodejs.org) 22.13 or newer.

```sh
npm install
npm run dev        # development server, prints the address to open
npm run build      # type-check and build to dist/
npm run preview    # serve the production build
```

## Test it

```sh
npm test                          # unit and property tests
npm run lint                      # ESLint and Prettier
npx playwright install            # once, to download the test browsers
npm run test:e2e                  # browser tests (uses the production build)
npm run test:e2e -- --project=chromium
```

The logic is checked against independent methods, not only fixed examples. The minimizer is compared with brute force on every 3- and 4-variable function. Simulated glitches are compared with K-map hazard analysis. Synthesized state machines are run against their diagrams on random inputs.

## Deploy it

Every push to `main` runs [the CI workflow](.github/workflows/ci.yml). If all checks pass in Chromium, Firefox and WebKit, it publishes to GitHub Pages. To deploy a fork, set **Settings → Pages → Source** to **GitHub Actions**. The build uses relative paths, so `dist/` also works on any static web host.

## More documentation

- [Instructor guide](docs/INSTRUCTOR.md): lecture demonstrations and assignment ideas
- [Architecture](docs/ARCHITECTURE.md): how the code is organized
- [Design decisions](docs/DECISIONS.md): conventions and trade-offs, including the skew sign
