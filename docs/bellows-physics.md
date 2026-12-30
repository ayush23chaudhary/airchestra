# Bellows & Air Reservoir Physics (`BellowsEngine.ts`)

Simplified real-time differential model (musical approximation, not CFD):

```
dA/dt = pumpInflow - leakageRate - totalActiveReedConsumption
pressure = (A <= 0.002) ? 0 : A ^ 0.78
```

- `totalActiveReedConsumption` scales with `activeNoteCount`, `enabledRegisterCount` (`0.55 + count * 0.25`), `couplerEnabled` (`×1.32`), and `activeDroneCount`.
- Zero air produces silence while mechanically held keys stay depressed.
- Restoring pressure smoothly re-excites held notes with zero clicks (exponential smoothing coefficient on `targetPressure`).
- Modes: **Automatic** (default smooth proportional controller + subtle organic drift), **Keyboard (`Space`)** (bounded single-stroke mode or optional continuous hold), **Virtual Drag** (velocity/displacement mapped to inflow), and **Physical Lid** (dead-zone filtered angular velocity delta).
- Inactive tab jumps clamp `dt <= 0.1 s`.
