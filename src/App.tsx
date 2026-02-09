import { useState, useMemo, useRef } from 'react';

type PullMode = 'pull-up' | 'pull-down' | 'floating';

const KEYPAD_KEYS = [
  ['1', '2', '3', 'A'],
  ['4', '5', '6', 'B'],
  ['7', '8', '9', 'C'],
  ['*', '0', '#', 'D'],
];

const getWireColor = (isHigh: boolean) => isHigh ? '#22c55e' : '#ef4444';

type SegmentType =
  | 'row-mcu'
  | 'row-h-left'
  | 'row-h-right'
  | 'switch-top'
  | 'switch-bot'
  | 'col-mcu-h1'
  | 'col-mcu-v1'
  | 'col-mcu-h2'
  | 'col-mcu-v2';

interface WireSegment {
  key: string;
  d: string;
  row: number;
  col: number;
  type: SegmentType;
  cols?: number[];
}

function buildSegments(): WireSegment[] {
  const segs: WireSegment[] = [];

  for (let row = 0; row < 4; row++) {
    const y = 130 + row * 100;
    segs.push({ key: `row-mcu-${row}`, d: `M 200 ${y} H 240`, row, col: -1, type: 'row-mcu' });
  }

  for (let row = 0; row < 4; row++) {
    const rowY = 130 + row * 100;
    for (let col = 0; col < 4; col++) {
      const colX = 280 + col * 100;
      const leftStart = col === 0 ? 240 : (colX - 50);
      segs.push({
        key: `row-hl-${row}-${col}`,
        d: `M ${leftStart} ${rowY} H ${colX}`,
        row, col, type: 'row-h-left'
      });
      if (col < 3) {
        const rightEnd = colX + 50;
        segs.push({
          key: `row-hr-${row}-${col}`,
          d: `M ${colX} ${rowY} H ${rightEnd}`,
          row, col, type: 'row-h-right'
        });
      }
    }
  }

  for (let row = 0; row < 4; row++) {
    const rowY = 130 + row * 100;
    for (let col = 0; col < 4; col++) {
      const colX = 280 + col * 100;
      segs.push({ key: `sw-top-${row}-${col}`, d: `M ${colX} ${rowY} V ${rowY + 15}`, row, col, type: 'switch-top' });
    }
  }

  for (let row = 0; row < 4; row++) {
    const rowY = 130 + row * 100;
    const switchBottom = rowY + 70;
    const nextY = row < 3 ? (130 + (row + 1) * 100) : 510;
    for (let col = 0; col < 4; col++) {
      const colX = 280 + col * 100;
      segs.push({ key: `sw-bot-${row}-${col}`, d: `M ${colX} ${switchBottom} V ${nextY}`, row, col, type: 'switch-bot' });
    }
  }

  for (let col = 0; col < 4; col++) {
    const pinY = 430 + col * 25 + 70;
    segs.push({ key: `col-mcu-h1-${col}`, d: `M 160 ${pinY} H 200`, row: -1, col, type: 'col-mcu-h1' });
  }

  const colPinYs = [0, 1, 2, 3].map(c => 430 + c * 25 + 70);
  const yStops = [...new Set([...colPinYs, 540])].sort((a, b) => a - b);

  for (let i = 0; i < yStops.length - 1; i++) {
    const yTop = yStops[i];
    const yBot = yStops[i + 1];
    const passingCols = [0, 1, 2, 3].filter(c => {
      const pinY = colPinYs[c];
      const minY = Math.min(pinY, 540);
      const maxY = Math.max(pinY, 540);
      return yTop >= minY && yBot <= maxY;
    });
    segs.push({
      key: `col-mcu-v1-${i}`,
      d: `M 200 ${yTop} V ${yBot}`,
      row: -1, col: -1, type: 'col-mcu-v1',
      cols: passingCols,
    });
  }

  const colEndXs = [0, 1, 2, 3].map(c => 280 + c * 100);
  const xStops = [200, ...colEndXs].sort((a, b) => a - b);

  for (let i = 0; i < xStops.length - 1; i++) {
    const xLeft = xStops[i];
    const xRight = xStops[i + 1];
    const passingCols = [0, 1, 2, 3].filter(c => colEndXs[c] >= xRight);
    segs.push({
      key: `col-mcu-h2-${i}`,
      d: `M ${xLeft} 540 H ${xRight}`,
      row: -1, col: -1, type: 'col-mcu-h2',
      cols: passingCols,
    });
  }

  for (let col = 0; col < 4; col++) {
    const endX = 280 + col * 100;
    segs.push({ key: `col-mcu-v2-${col}`, d: `M ${endX} 540 V 510`, row: -1, col, type: 'col-mcu-v2' });
  }

  return segs;
}

const ALL_SEGMENTS = buildSegments();

type WireState = 'solid' | 'active-dashed' | 'inactive-dashed';

export function App() {
  const [outdr, setOutdr] = useState(0b1111);
  const [pullModes, setPullModes] = useState<PullMode[]>(['pull-up', 'pull-up', 'pull-up', 'pull-up']);
  const [pressedKeys, setPressedKeys] = useState<Set<string>>(new Set());

  const floatingValues = useRef<boolean[]>([true, true, true, true]);

  const indr = useMemo(() => {
    let result = 0;
    for (let row = 0; row < 4; row++) {
      let isGrounded = false;
      for (let col = 0; col < 4; col++) {
        const colIsLow = ((outdr >> col) & 1) === 0;
        if (colIsLow && pressedKeys.has(`${row}-${col}`)) {
          isGrounded = true;
          break;
        }
      }

      let pinState: boolean;
      if (isGrounded) {
        pinState = false;
      } else if (pullModes[row] === 'pull-up') {
        pinState = true;
      } else if (pullModes[row] === 'pull-down') {
        pinState = false;
      } else {
        pinState = floatingValues.current[row];
      }

      if (pinState) result |= (1 << row);
    }
    return result;
  }, [outdr, pressedKeys, pullModes]);

  const activeColForRow = (row: number): number => {
    for (let col = 0; col < 4; col++) {
      if (((outdr >> col) & 1) === 0 && pressedKeys.has(`${row}-${col}`)) return col;
    }
    return -1;
  };

  const activeRowForCol = (col: number): number => {
    if (((outdr >> col) & 1) === 1) return -1;
    for (let row = 0; row < 4; row++) {
      if (pressedKeys.has(`${row}-${col}`)) return row;
    }
    return -1;
  };

  const colIsScanning = (col: number): boolean => ((outdr >> col) & 1) === 0;
  const colIsFullyActive = (col: number): boolean => activeRowForCol(col) >= 0;
  const getColColor = (col: number): string => getWireColor(((outdr >> col) & 1) === 1);

  const getSegmentState = (seg: WireSegment): WireState => {
    const { row, col, type, cols } = seg;

    if (type === 'row-mcu') return 'solid';

    if (type === 'col-mcu-h1' || type === 'col-mcu-v2') {
      if (colIsFullyActive(col)) return 'solid';
      if (colIsScanning(col)) return 'active-dashed';
      return 'inactive-dashed';
    }

    if ((type === 'col-mcu-v1' || type === 'col-mcu-h2') && cols) {
      if (cols.some(c => colIsFullyActive(c))) return 'solid';
      if (cols.some(c => colIsScanning(c))) return 'active-dashed';
      return 'inactive-dashed';
    }

    if (type === 'row-h-left') {
      const ac = activeColForRow(row);
      if (ac >= 0 && col <= ac) return 'solid';
      if (ac >= 0) return 'active-dashed';
      if (colIsFullyActive(col)) return 'active-dashed';
      return 'inactive-dashed';
    }

    if (type === 'row-h-right') {
      const ac = activeColForRow(row);
      if (ac >= 0 && col < ac) return 'solid';
      if (ac >= 0) return 'active-dashed';
      if (colIsFullyActive(col)) return 'active-dashed';
      return 'inactive-dashed';
    }

    if (type === 'switch-top') {
      const isActive = colIsScanning(col) && pressedKeys.has(`${row}-${col}`);
      if (isActive) return 'solid';
      if (colIsScanning(col)) return 'active-dashed';
      if (activeColForRow(row) >= 0 || colIsFullyActive(col)) return 'active-dashed';
      return 'inactive-dashed';
    }

    if (type === 'switch-bot') {
      const isActive = colIsScanning(col) && pressedKeys.has(`${row}-${col}`);
      if (isActive) return 'solid';
      const activeRow = activeRowForCol(col);
      if (activeRow >= 0 && row >= activeRow) return 'solid';
      if (colIsScanning(col)) return 'active-dashed';
      if (activeRow >= 0) return 'active-dashed';
      if (activeColForRow(row) >= 0) return 'active-dashed';
      return 'inactive-dashed';
    }

    return 'inactive-dashed';
  };

  const getSegmentColor = (seg: WireSegment): string => {
    const { row, col, type, cols } = seg;

    if (type === 'row-mcu' || type === 'row-h-left' || type === 'row-h-right') {
      return row >= 0 ? getWireColor(((indr >> row) & 1) === 1) : 'hsla(0, 0%, 44%, 1.00)';
    }

    if (type === 'switch-top' || type === 'switch-bot') {
      return getColColor(col);
    }

    if ((type === 'col-mcu-v1' || type === 'col-mcu-h2') && cols && cols.length > 0) {
      const fullyActive = cols.find(c => colIsFullyActive(c));
      if (fullyActive !== undefined) return getColColor(fullyActive);
      const scanning = cols.find(c => colIsScanning(c));
      if (scanning !== undefined) return getColColor(scanning);
      return getColColor(cols[0]);
    }

    if (type === 'col-mcu-h1' || type === 'col-mcu-v2') {
      return getColColor(col);
    }

    return '#64748b';
  };

  const sortedSegments = useMemo(() => {
    const layerOrder: Record<WireState, number> = {
      'inactive-dashed': 0,
      'active-dashed': 1,
      'solid': 2,
    };

    const evaluated = ALL_SEGMENTS.map(seg => ({
      seg,
      state: getSegmentState(seg),
      color: getSegmentColor(seg),
    }));

    return evaluated.sort((a, b) => layerOrder[a.state] - layerOrder[b.state]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outdr, pressedKeys, indr]);

  const toggleKey = (row: number, col: number) => {
    const key = `${row}-${col}`;
    setPressedKeys(prev => {
      const newSet = new Set(prev);
      if (newSet.has(key)) newSet.delete(key);
      else newSet.add(key);
      return newSet;
    });
  };

  const toggleOutdrBit = (bit: number) => {
    setOutdr(prev => prev ^ (1 << bit));
  };

  const cyclePullMode = (row: number) => {
    setPullModes(prev => {
      const modes: PullMode[] = ['pull-up', 'pull-down', 'floating'];
      const newModes = [...prev];
      const currentIdx = modes.indexOf(newModes[row]);
      const nextMode = modes[(currentIdx + 1) % 3];
      newModes[row] = nextMode;

      if (nextMode === 'floating') {
        floatingValues.current[row] = Math.random() > 0.5;
      }

      return newModes;
    });
  };

  const formatBinary = (val: number) => val.toString(2).padStart(4, '0');

  const getPullColor = (mode: PullMode) =>
    mode === 'pull-up' ? '#22c55e' : mode === 'pull-down' ? '#ef4444' : '#eab308';

  return (
    <div className="min-h-screen bg-black text-white p-4">
      <h1 className="text-2xl font-bold text-center mb-2 text-cyan-400">
        CH32V307 RISC-V 4x4 MATRIX KEYPAD SIMULATOR
      </h1>
      <p className="text-center text-slate-400 text-sm mb-4">
        Klicka på OUTDR-pins för att ändra utgång • Klicka på tangenter för att trycka • Klicka på resistorer för att ändra pull-mode
      </p>

      <div className="flex justify-center">
        <svg viewBox="0 0 900 600" className="w-full max-w-5xl" style={{ maxHeight: '75vh' }}>
          <defs>
            <filter id="glow">
              <feGaussianBlur stdDeviation="0.0" result="coloredBlur"/>
              <feMerge>
                <feMergeNode in="coloredBlur"/>
                <feMergeNode in="SourceGraphic"/>
              </feMerge>
            </filter>
          </defs>

          <rect width="100%" height="100%" fill="#000000" />

          <pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#5d5d5dff" strokeWidth="0.5"/>
          </pattern>
          <rect width="100%" height="100%" fill="url(#grid)" />

          <line x1="700" y1="30" x2="700" y2="550" stroke="#22c55e" strokeWidth="3" />
          <text x="700" y="20" textAnchor="middle" fill="#22c55e" fontSize="12" fontWeight="bold">VCC (3.3V)</text>
          <text x="715" y="35" fill="#22c55e" fontSize="10">+</text>

          <line x1="750" y1="30" x2="750" y2="535" stroke="#64748b" strokeWidth="3" />
          <text x="750" y="20" textAnchor="middle" fill="#64748b" fontSize="12" fontWeight="bold">GND</text>

          <g transform="translate(750, 530)">
            <line x1="0" y1="0" x2="0" y2="10" stroke="#64748b" strokeWidth="3"/>
            <line x1="-15" y1="10" x2="15" y2="10" stroke="#64748b" strokeWidth="3"/>
            <line x1="-10" y1="15" x2="10" y2="15" stroke="#64748b" strokeWidth="2"/>
            <line x1="-5" y1="20" x2="5" y2="20" stroke="#64748b" strokeWidth="1"/>
          </g>

          <g transform="translate(10, 80)">
            <rect x="10" y="60" width="120" height="140" rx="4" fill="#0a0a0a" stroke="#f97316" strokeWidth="1"/>
            <text x="70" y="80" textAnchor="middle" fill="#f97316" fontSize="11" fontWeight="bold">OUTDR</text>
            <text x="70" y="95" textAnchor="middle" fill="#64748b" fontSize="9">Output Data Register</text>
            <text x="70" y="115" textAnchor="middle" fill="#f97316" fontSize="12" fontFamily="monospace">
              0x{outdr.toString(16).toUpperCase()} = {formatBinary(outdr)}
            </text>

            {[0, 1, 2, 3].map(i => {
              const isHigh = ((outdr >> i) & 1) === 1;
              const y = 135 + i * 14;
              return (
                <g key={`outdr-${i}`}>
                  <text x="20" y={y} fill="#94a3b8" fontSize="10" fontFamily="monospace">PA{i}:</text>
                  <rect x="45" y={y - 10} width="20" height="12" rx="2" fill={isHigh ? '#22c55e' : '#ef4444'}/>
                  <text x="55" y={y} textAnchor="middle" fill="white" fontSize="9" fontWeight="bold">{isHigh ? '1' : '0'}</text>
                </g>
              );
            })}

            <rect x="10" y="230" width="120" height="140" rx="4" fill="#0a0a0a" stroke="#06b6d4" strokeWidth="1"/>
            <text x="70" y="250" textAnchor="middle" fill="#06b6d4" fontSize="11" fontWeight="bold">INDR</text>
            <text x="70" y="265" textAnchor="middle" fill="#64748b" fontSize="9">Input Data Register</text>
            <text x="70" y="280" textAnchor="middle" fill="#06b6d4" fontSize="12" fontFamily="monospace">
              0x{indr.toString(16).toUpperCase()} = {formatBinary(indr)}
            </text>

            {[0, 1, 2, 3].map(i => {
              const isHigh = ((indr >> i) & 1) === 1;
              const y = 300 + i * 17;
              return (
                <g key={`indr-${i}`}>
                  <text x="40" y={y} fill="#94a3b8" fontSize="10" fontFamily="monospace">PB{i}:</text>
                  <rect x="65" y={y - 10} width="20" height="15" rx="2" fill={isHigh ? '#22c55e' : '#ef4444'}/>
                  <text x="75" y={y} textAnchor="middle" fill="white" fontSize="9" fontWeight="bold">{isHigh ? '1' : '0'}</text>
                </g>
              );
            })}

            {[0, 1, 2, 3].map(i => {
              const isHigh = ((outdr >> i) & 1) === 1;
              const y = 417 + i * 25;
              return (
                <g key={`pa-pin-${i}`} onClick={() => toggleOutdrBit(i)} className="cursor-pointer" style={{ filter: 'url(#glow)' }}>
                  <rect x="125" y={y - 8} width="20" height="20" rx="1" fill={isHigh ? '#22c55e' : '#ef4444'} stroke="#fff" strokeWidth="1"/>
                  <text x="135" y={y + 4} textAnchor="middle" fill="white" fontSize="9" fontWeight="bold">PA{i}</text>
                </g>
              );
            })}
          </g>

          {sortedSegments.map(({ seg, state, color }) => (
            <path key={seg.key} d={seg.d} fill="none" stroke={color} strokeWidth={1.1}
              strokeDasharray={state === 'solid' ? 'none' : '4,3'} />
          ))}

          {[0, 1, 2, 3].map(col => {
            const isHigh = ((outdr >> col) & 1) === 1;
            const endX = 280 + col * 100;
            return (
              <text key={`col-label-${col}`} x={endX} y="565" textAnchor="middle" fill={getWireColor(isHigh)} fontSize="10" fontWeight="bold">
                COL{col}
              </text>
            );
          })}

          {[0, 1, 2, 3].map(row => {
            const isHigh = ((indr >> row) & 1) === 1;
            const y = 130 + row * 100;
            const pullMode = pullModes[row];
            const pullColor = getPullColor(pullMode);

            return (
              <g key={`row-${row}`}>
                <circle cx="240" cy={y} r="4" fill={getWireColor(isHigh)} />
                <line x1="240" y1={y} x2="240" y2={y - 15} stroke={getWireColor(isHigh)} strokeWidth="2" />

                <g onClick={() => cyclePullMode(row)} className="cursor-pointer"
                  transform={`translate(240, ${y - 55})`}>
                  <rect x="-15" y="-5" width="30" height="40" fill="transparent" />
                  <path d="M 0 -1 L 0 5 L 6 8 L -6 14 L 6 20 L -6 26 L 0 30 L 0 45"
                    fill="none" stroke={pullColor} strokeWidth="2" />
                  <rect x="-8" y="5" width="16" height="32" rx="2" fill="none"
                    stroke={pullColor} strokeWidth="1"
                    strokeDasharray={pullMode === 'floating' ? '3,2' : 'none'}/>
                </g>

                {pullMode === 'pull-up' && (
                  <>
                    <line x1="240" y1={y - 55} x2="240" y2={y - 70} stroke={pullColor} strokeWidth="2" />
                    <line x1="240" y1={y - 70} x2="700" y2={y - 70} stroke={pullColor} strokeWidth="1" />
                  </>
                )}
                {pullMode === 'pull-down' && (
                  <>
                    <line x1="240" y1={y - 55} x2="240" y2={y - 70} stroke={pullColor} strokeWidth="2" />
                    <line x1="240" y1={y - 70} x2="750" y2={y - 70} stroke={pullColor} strokeWidth="1" />
                  </>
                )}
                {pullMode === 'floating' && (
                  <>
                    <line x1="240" y1={y - 55} x2="240" y2={y - 75} stroke={pullColor} strokeWidth="2" />
                    <circle cx="240" cy={y - 75} r="3" fill="none" stroke={pullColor} strokeWidth="2" />
                  </>
                )}

                <text x="225" y={y - 30} textAnchor="end" fontSize="9" fill={pullColor}>
                  {pullMode === 'pull-up' ? '↑ Pull-Up' : pullMode === 'pull-down' ? '↓ Pull-Down' : '~ Float'}
                </text>

                <text x="165" y={y + 4} fill="#94a3b8" fontSize="10" fontWeight="bold">ROW{row}</text>
                <text x="170" y={y + 15} fill={getWireColor(isHigh)} fontSize="9">PB{row}</text>
              </g>
            );
          })}

          {[0, 1, 2, 3].map(row => {
            const rowY = 130 + row * 100;
            return [0, 1, 2, 3].map(col => {
              const colX = 280 + col * 100;
              const colLow = colIsScanning(col);
              const keyId = `${row}-${col}`;
              const isPressed = pressedKeys.has(keyId);
              const isActive = isPressed && colLow;
              const keyLabel = KEYPAD_KEYS[row][col];
              const colColor = getColColor(col);

              const thinLineColor = colLow ? colColor : '#475569';
              const thinLineDash = isActive ? 'none' : '2,2';

              const switchColor = isPressed
                ? (isActive ? '#ef4444' : '#22c55e')
                : '#334155';

              return (
                <g key={keyId} onClick={() => toggleKey(row, col)} className="cursor-pointer">
                  <g transform={`translate(${colX}, ${rowY + 35})`}>
                    <line x1="0" y1="-13" x2="0" y2="8"
                      stroke={thinLineColor} strokeWidth="1" strokeDasharray={thinLineDash} />
                    <circle cx="0" cy="-17" r="4" fill={switchColor} />
                    <line x1="0" y1="-17"
                      x2={isPressed ? "0" : "25"} y2={isPressed ? "10" : "0"}
                      stroke={switchColor} strokeWidth="2" strokeLinecap="round" />
                    <circle cx="0" cy="15" r="4" fill={switchColor} />
                    <rect x="-18" y="8" width="36" height="25" rx="4"
                      fill={isPressed ? (isActive ? '#ef4444' : '#f97316') : '#1a1a1a'}
                      stroke={isPressed ? '#fff' : '#475569'} strokeWidth="1"/>
                    <text x="0" y="25" textAnchor="middle" fill="white" fontSize="12" fontWeight="bold">
                      {keyLabel}
                    </text>
                  </g>
                  {isActive && (
                    <text x={colX + 25} y={rowY + 60} fill="#ef4444" fontSize="8">⚡ GND</text>
                  )}
                </g>
              );
            });
          })}

          <g transform="translate(780, 100)">
            <text x="0" y="0" fill="#94a3b8" fontSize="12" fontWeight="bold">Förklaring:</text>
            <line x1="0" y1="20" x2="30" y2="20" stroke="#22c55e" strokeWidth="3"/>
            <text x="40" y="24" fill="#94a3b8" fontSize="10">HIGH (1)</text>
            <line x1="0" y1="40" x2="30" y2="40" stroke="#ef4444" strokeWidth="3"/>
            <text x="40" y="44" fill="#94a3b8" fontSize="10">LOW (0)</text>
            <rect x="0" y="55" width="20" height="15" rx="2" fill="#1a1a1a" stroke="#475569"/>
            <text x="40" y="67" fill="#94a3b8" fontSize="10">Tangent</text>
            <rect x="0" y="80" width="20" height="15" rx="2" fill="#f97316"/>
            <text x="40" y="92" fill="#94a3b8" fontSize="10">Tryckt</text>
            <rect x="0" y="105" width="20" height="15" rx="2" fill="#ef4444"/>
            <text x="40" y="117" fill="#94a3b8" fontSize="10">Aktiv (→GND)</text>
          </g>

          <g transform="translate(780, 250)">
            <text x="0" y="0" fill="#64748b" fontSize="10">Interaktion:</text>
            <text x="0" y="15" fill="#64748b" fontSize="9">• Klicka PA0-3</text>
            <text x="0" y="28" fill="#64748b" fontSize="9">  för OUTDR</text>
            <text x="0" y="45" fill="#64748b" fontSize="9">• Klicka tangent</text>
            <text x="0" y="58" fill="#64748b" fontSize="9">  för att trycka</text>
            <text x="0" y="75" fill="#64748b" fontSize="9">• Klicka resistor</text>
            <text x="0" y="88" fill="#64748b" fontSize="9">  för pull-mode</text>
          </g>

          <g transform="translate(780, 360)">
            <text x="0" y="0" fill="#94a3b8" fontSize="11" fontWeight="bold">Snabbscan:</text>
            {[0, 1, 2, 3].map(col => (
              <g key={col} onClick={() => setOutdr(~(1 << col) & 0xF)} className="cursor-pointer">
                <rect x="0" y={15 + col * 28} width="80" height="22" rx="4"
                  fill={outdr === (~(1 << col) & 0xF) ? '#3b82f6' : '#1a1a1a'} stroke="#475569"/>
                <text x="40" y={30 + col * 28} textAnchor="middle" fill="white" fontSize="10">Scan COL{col}</text>
              </g>
            ))}
            <g onClick={() => setOutdr(0xF)} className="cursor-pointer">
              <rect x="0" y="130" width="80" height="22" rx="4" fill="#1a1a1a" stroke="#475569"/>
              <text x="40" y="145" textAnchor="middle" fill="white" fontSize="10">Alla HIGH</text>
            </g>
          </g>

          <text x="600" y="563" fill="#f97316" fontSize="9"> ← Kolumner (Output)</text>
          <text x="120" y="115" fill="#06b6d4" fontSize="9"> Rader (Input) ↓</text>
        </svg>
      </div>

      <div className="flex justify-center gap-8 mt-4 text-sm font-mono">
        <div className="bg-neutral-900 px-4 py-2 rounded-lg border border-neutral-800">
          <span className="text-orange-400">OUTDR: </span>
          <span className="text-white">0x{outdr.toString(16).toUpperCase()} ({formatBinary(outdr)})</span>
        </div>
        <div className="bg-neutral-900 px-4 py-2 rounded-lg border border-neutral-800">
          <span className="text-cyan-400">INDR: </span>
          <span className="text-white">0x{indr.toString(16).toUpperCase()} ({formatBinary(indr)})</span>
        </div>
        <div className="bg-neutral-900 px-4 py-2 rounded-lg border border-neutral-800">
          <span className="text-slate-400">Tryckta: </span>
          <span className="text-white">
            {pressedKeys.size === 0 ? 'Inga' :
              Array.from(pressedKeys).map(k => {
                const [r, c] = k.split('-').map(Number);
                return KEYPAD_KEYS[r][c];
              }).join(', ')}
          </span>
        </div>
      </div>
    </div>
  );
}