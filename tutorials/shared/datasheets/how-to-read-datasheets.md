# How to Read Component Datasheets

## Why Datasheets Matter

A datasheet is the manufacturer's official document that tells you everything about a component: what it can do, what will destroy it, and how to use it correctly in your circuit. **Every design decision should reference the datasheet.**

---

## Structure of a Typical Datasheet

Most datasheets follow this structure:

1. **Title / Part Number** — component name and brief description
2. **Features** — key selling points
3. **Package Drawing** — physical dimensions and pin identification
4. **Absolute Maximum Ratings** — limits that must NEVER be exceeded
5. **Electrical Characteristics** — guaranteed performance specs with test conditions
6. **Typical Characteristics (Graphs)** — visual curves showing how parameters vary
7. **Application Information** — usage notes, example circuits

---

## 2N2222A — NPN Transistor Datasheet Guide

**Source:** ON Semiconductor P2N2222A-D (local: pdfs/2N2222A-onsemi.pdf)

### Reading the Maximum Ratings Table

```
Characteristic                    Symbol    Value    Unit
Collector-Emitter Voltage         VCEO      50       Vdc
Collector-Base Voltage            VCBO      75       Vdc
Emitter-Base Voltage              VEBO      6.0      Vdc
Collector Current - Continuous    IC        800      mAdc
Total Device Dissipation          PT        500      mW
```

**How to interpret:**
- **VCEO = 50V**: Never let the voltage between collector and emitter exceed 50V, or the transistor may break down. In a 12V circuit, you're safe (12V << 50V).
- **IC = 800mA**: Maximum continuous collector current. If your load draws more than 800mA, use a bigger transistor (like TIP31).
- **PT = 500mW**: Total power the transistor can dissipate. Calculate: P = VCE × IC. If your Q-point is VCE=6V, IC=50mA → P = 300mW (safe, under 500mW).
- **VEBO = 6V**: Never apply more than 6V to the base-emitter junction in reverse. This is usually not an issue unless you're driving the base with signals that swing negative.

### Reading hFE (Current Gain)

The 2N2222A datasheet shows hFE varies with collector current:

```
IC = 0.1mA, VCE=10V:  hFE min = 50
IC = 1.0mA, VCE=10V:  hFE min = 75, max = 325
IC = 10mA,  VCE=10V:  hFE min = 100
IC = 150mA, VCE=10V:  hFE min = 100, max = 300
IC = 500mA, VCE=10V:  hFE min = 30
```

**Key lessons:**
- hFE is NOT a fixed number — it changes with operating current
- At very low IC (0.1mA) and very high IC (500mA), gain drops significantly
- The "sweet spot" for 2N2222A is IC = 1-150mA where hFE is 100-325
- **Always design using hFE(min)**, never typical or max. Your specific transistor could be anywhere in the range.
- The graph (Figure 1 in datasheet) shows this visually — hFE peaks around IC = 10-50mA

### Reading VCE(sat) and VBE(sat)

```
Collector-Emitter Saturation Voltage (VCE(sat)):
  IC=150mA, IB=15mA:  max 0.3V
  IC=500mA, IB=50mA:  max 1.0V

Base-Emitter Saturation Voltage (VBE(sat)):
  IC=150mA, IB=15mA:  min 0.6V, max 1.2V
```

**How to use:**
- **VCE(sat)** is the voltage "wasted" across the transistor when it's fully ON as a switch. For switching circuits, subtract this from VCC when calculating load current: IC = (VCC - VCE(sat)) / RC.
- At IC=150mA, VCE(sat) is only 0.3V — almost like a closed switch. But at IC=500mA, it rises to 1.0V — more voltage is wasted as heat.
- **VBE(sat)** tells you the base-emitter voltage needed for saturation. Use 0.7V as a typical value for base resistor calculations: RB = (Vdrive - 0.7) / IB.
- The condition "IB=15mA" at "IC=150mA" means the base overdrive ratio is IC/IB = 10. This is the standard 10:1 overdrive for guaranteed saturation.

### Reading the Characteristic Graphs

**Figure 1 — DC Current Gain vs Collector Current:**
- X-axis: IC (logarithmic, 0.1mA to 1A)
- Y-axis: hFE (linear, 0 to 400)
- Three curves for different temperatures: -55°C, 25°C, 150°C
- At 25°C, hFE peaks at ~300 around IC=10mA, drops at both extremes
- **Temperature effect**: hFE INCREASES with temperature. This is why fixed bias is unstable — as the transistor heats up, IC increases, which heats it more (thermal runaway).

**Figure 3 — VCE(sat) vs IC:**
- Shows how saturation voltage increases with collector current
- At IC=10mA: VCE(sat) ≈ 0.05V (very low)
- At IC=100mA: VCE(sat) ≈ 0.15V
- At IC=500mA: VCE(sat) ≈ 0.5-1.0V (significant)
- **Design impact**: For high-current switching, the voltage drop across the transistor matters. At 500mA with VCE(sat)=1V, the transistor dissipates P = 1V × 500mA = 500mW — right at its limit!

### Pinout Warning

The 2N2222A comes in two packages with DIFFERENT pinouts:
- **TO-18 (metal can)**: Pin 1=Emitter, Pin 2=Base, Pin 3=Collector (tab near emitter)
- **TO-92 (plastic)**: Varies by manufacturer! Some use E-B-C, others C-B-E
- **Always check the specific manufacturer's datasheet for your package**

---

## BC547B — NPN Transistor Datasheet Guide

**Source:** Fairchild BC546/547/548/549/550 (local: pdfs/BC547-sparkfun.pdf)

### Key Differences from 2N2222A

| Parameter | 2N2222A | BC547B | Practical Impact |
|-----------|---------|--------|-----------------|
| IC max | 800mA | 100mA | BC547 for small loads only |
| VCEO | 50V | 45V | Similar voltage range |
| hFE | 100-300 | 200-450 | BC547B has higher gain |
| VCE(sat) | 0.3V at 150mA | 0.09V at 10mA | BC547 is a better switch for low current |
| Package | TO-18 | TO-92 | Both common through-hole |
| Pinout | E-B-C | C-B-E | DIFFERENT! Easy to confuse |

### hFE Classification System

The BC547 family uses letter grades for hFE:

```
Grade A: hFE = 110 - 220
Grade B: hFE = 200 - 450    ← BC547B
Grade C: hFE = 420 - 800
```

**Why this matters:**
- If you buy "BC547" without a grade letter, you could get ANY hFE from 110-800
- "BC547B" guarantees 200-450 — a tighter, more predictable range
- For voltage divider bias designs, the grade doesn't matter much (RE stabilizes the Q-point)
- For fixed bias, you MUST know the grade or your Q-point could be way off

### Reading the Characteristic Curves

**Figure 1 — Static Characteristic (IC vs VCE):**
- Family of curves at different IB values (50µA to 400µA)
- Each curve shows IC rising steeply in saturation (VCE < 0.3V), then flattening in active region
- The flat region is where amplifiers operate — IC is nearly constant regardless of VCE
- The slight upward slope in the active region is the **Early effect**

**Figure 3 — DC Current Gain vs IC:**
- Shows hFE peaks around IC = 1-10mA (typical 300-500 for B grade)
- Drops at very low IC (< 0.1mA) and very high IC (> 50mA)
- At IC = 100mA (the absolute max), hFE drops to about 50
- **Design implication**: Operating at IC = 1-10mA gives the best gain

### Pinout — CRITICAL

```
TO-92 package, flat side facing you:
  Left = Collector (C)
  Center = Base (B)
  Right = Emitter (E)
```

This is OPPOSITE to the 2N2222A TO-92 variant! Swapping them will destroy the transistor or at minimum not work. **Always verify with a multimeter in diode mode before powering up.**

---

## 1N4148 — Switching Diode Datasheet Guide

**Source:** Vishay 1N4148, Document 81857, Rev. 1.6 (local: pdfs/1N4148-vishay.pdf)

### Absolute Maximum Ratings

```
Repetitive Peak Reverse Voltage  VRRM    100V     ← peak AC voltage limit
Reverse Voltage (DC)             VR      75V      ← continuous DC limit
Forward Continuous Current       IF      300mA    ← steady-state limit
Peak Forward Surge Current       IFSM    2A       ← 1µs pulse only!
Power Dissipation                Ptot    500mW    ← at TL ≤ 25°C
```

**Key points:**
- Two reverse voltage ratings: VRRM (100V) for pulsed/AC, VR (75V) for continuous DC. Use the lower one (75V) for DC circuits.
- IF = 300mA is the continuous limit. For most signal circuits (1-50mA), this is plenty.
- The 2A surge rating is for extremely short pulses only (1µs). Don't rely on it for continuous operation.

### Forward Voltage (VF)

```
IF = 10mA:   VF max = 1.0V
```

The datasheet only gives the max at one current. But Figure 2 shows VF vs IF:
- At IF = 0.1mA: VF ≈ 0.3-0.4V
- At IF = 1mA: VF ≈ 0.5-0.6V
- At IF = 10mA: VF ≈ 0.65-0.75V (the commonly quoted "0.7V")
- At IF = 100mA: VF ≈ 0.85-0.95V

**Design rule:** Use VF = 0.7V for calculations at moderate currents (1-50mA). For precision, read the graph at your specific operating current.

### Reverse Current (IR)

```
VR = 20V, 25°C:    IR max = 25nA
VR = 20V, 150°C:   IR max = 50µA     ← 2000x increase!
```

**Temperature effect is dramatic:** At 25°C, the 1N4148 blocks almost perfectly (25nA leakage). At 150°C, leakage jumps to 50µA. For high-temperature applications, this matters.

### Reverse Recovery Time (trr)

```
IF = 10mA, VR = 6V, RL = 100Ω:  trr max = 4ns
```

This is why the 1N4148 is called a "fast switching diode" — it can switch from conducting to blocking in 4 nanoseconds. Compare to a 1N4007 rectifier diode which has trr > 2µs (500x slower).

**When does trr matter?**
- Switching power supplies (MHz frequencies)
- Signal demodulation / envelope detection
- Logic level shifting
- For DC circuits and low-frequency switching, trr is irrelevant

### Identifying the Cathode

The cathode is marked by a **black band** on the glass body. Current flows from **anode (no band)** to **cathode (band)**, which is the same direction as the arrow in the schematic symbol.

### What the 1N4148 is NOT Good For

- **Power rectification**: Use 1N4001-1N4007 series (1A rated) instead
- **High-current flyback protection**: Use 1N4007 for motors >100mA
- **Zener regulation**: Use purpose-built Zener diodes
- **High-voltage blocking above 75V DC**: Use higher-rated diodes

---

## Standard 5mm LEDs — Guide

**Sources:** Multiple manufacturers (see leds.json for source list)

### Forward Voltage by Color

| Color | VF (typ) | VF (max) | Why it differs |
|-------|----------|----------|----------------|
| Red | 1.8-2.0V | 2.2V | AlGaInP semiconductor, smallest bandgap |
| Green | 2.0-2.1V | 2.5V | GaP semiconductor |
| Blue | 3.0V | 3.4V | InGaN semiconductor, larger bandgap |
| White | 3.0-3.2V | 3.6V | Blue LED + phosphor coating |

**Physics behind it:** LED color is determined by the semiconductor bandgap energy. Red photons have lower energy (1.8eV) than blue photons (3.0eV), so the forward voltage follows the same pattern.

**White LEDs** are actually blue LEDs with a yellow phosphor. The blue light excites the phosphor, which emits yellow. Blue + yellow = white. This is why white LEDs have similar VF to blue LEDs.

### How to Calculate the Current-Limiting Resistor

For ANY LED and supply voltage:

```
R = (Vsupply - VF) / IF

Where:
  Vsupply = your power supply voltage
  VF = LED forward voltage (use typ from datasheet)
  IF = desired current (usually 20mA for full brightness,
       5-10mA for indicator use)
```

Then round UP to the nearest standard resistor value (E24 series). Rounding up means slightly less current, which is always safer than more current.

### Why You Should NOT Trust "VF = 2V" from Random Websites

- VF varies by ±20% between LEDs from different manufacturers
- VF varies with current (lower at 5mA, higher at 30mA)
- VF varies with temperature (decreases ~2mV/°C)
- VF varies between individual LEDs from the same batch

**Best practice:**
1. Check the specific LED's datasheet if available
2. If no datasheet, use the conservative values from this guide
3. Always use the MAXIMUM VF when calculating the MINIMUM resistor (worst case for current)
4. Use the MINIMUM VF when calculating power dissipation (worst case for heat)

### LED Polarity

```
5mm LED:
  Longer leg = Anode (+)
  Shorter leg = Cathode (-)
  Flat edge on rim = Cathode side
```

If you connect an LED backwards, it won't light up (it blocks reverse current). It won't be damaged unless the reverse voltage exceeds ~5V, which shouldn't happen in most circuits with proper resistors.

---

## General Datasheet Reading Tips

1. **Always check the test conditions.** "hFE = 200" doesn't mean much without knowing at what IC and VCE it was measured.

2. **Min/Max vs Typical.** Design with min and max values (guaranteed). Typical is just an average — your specific component could be anywhere in the min-max range.

3. **Temperature matters.** Most specs are at 25°C. If your circuit operates at different temperatures, check the temperature graphs.

4. **Absolute Maximum ≠ Operating Range.** Maximum ratings are DAMAGE limits, not operating specs. Design your circuit to stay well below maximums (use 80% rule: never exceed 80% of any absolute maximum).

5. **Read the footnotes.** Critical details (pulse conditions, derating curves, test circuits) are often in footnotes.

6. **Check the pinout for YOUR package.** The same transistor in TO-18 and TO-92 packages may have different pin assignments.

7. **Graphs tell more than tables.** The characteristic curves show how parameters vary over the full operating range, not just at one test point.
