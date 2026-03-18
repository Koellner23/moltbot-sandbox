import { useState, useEffect, useCallback, useRef } from 'react'
import './PulsechainDashboard.css'

const PULSECHAIN_RPC = 'https://rpc.pulsechain.com'
const BLOCK_HISTORY = 12
const POLL_INTERVAL_MS = 4000

interface Block {
  number: number
  hash: string
  timestamp: number
  transactions: string[]
  gasUsed: string
  gasLimit: string
  miner: string
  baseFeePerGas?: string
  size: string
  difficulty: string
  parentHash: string
}

interface RpcBlock {
  number: string
  hash: string
  timestamp: string
  transactions: string[]
  gasUsed: string
  gasLimit: string
  miner: string
  baseFeePerGas?: string
  size: string
  difficulty: string
  parentHash: string
}

async function rpcCall<T>(method: string, params: unknown[]): Promise<T> {
  const res = await fetch(PULSECHAIN_RPC, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })
  const data = await res.json()
  if (data.error) throw new Error(data.error.message)
  return data.result
}

function hexToNumber(hex: string): number {
  return parseInt(hex, 16)
}

function hexToGwei(hex: string): string {
  const wei = BigInt(hex)
  const gwei = Number(wei) / 1e9
  return gwei.toFixed(2)
}

function parseBlock(raw: RpcBlock): Block {
  return {
    number: hexToNumber(raw.number),
    hash: raw.hash,
    timestamp: hexToNumber(raw.timestamp),
    transactions: raw.transactions,
    gasUsed: hexToNumber(raw.gasUsed).toString(),
    gasLimit: hexToNumber(raw.gasLimit).toString(),
    miner: raw.miner,
    baseFeePerGas: raw.baseFeePerGas ? hexToGwei(raw.baseFeePerGas) : undefined,
    size: hexToNumber(raw.size).toString(),
    difficulty: raw.difficulty,
    parentHash: raw.parentHash,
  }
}

function shortHash(hash: string): string {
  return `${hash.slice(0, 6)}…${hash.slice(-4)}`
}

function formatTimeAgo(timestamp: number): string {
  const diff = Math.floor(Date.now() / 1000) - timestamp
  if (diff < 60) return `${diff}s ago`
  return `${Math.floor(diff / 60)}m ago`
}

function gasPercent(used: string, limit: string): number {
  const u = Number(used)
  const l = Number(limit)
  if (!l) return 0
  return Math.round((u / l) * 100)
}

// ─── Sub-components ──────────────────────────────────────────────────────────

interface StatCardProps {
  label: string
  value: string
  sub?: string
  pulse?: boolean
}
function StatCard({ label, value, sub, pulse }: StatCardProps) {
  return (
    <div className={`pls-stat-card${pulse ? ' pls-stat-pulse' : ''}`}>
      <div className="pls-stat-label">{label}</div>
      <div className="pls-stat-value">{value}</div>
      {sub && <div className="pls-stat-sub">{sub}</div>}
    </div>
  )
}

interface BlockTileProps {
  block: Block
  isNew: boolean
  isSelected: boolean
  onClick: () => void
}
function BlockTile({ block, isNew, isSelected, onClick }: BlockTileProps) {
  const gp = gasPercent(block.gasUsed, block.gasLimit)
  return (
    <button
      className={`pls-block-tile${isNew ? ' pls-block-new' : ''}${isSelected ? ' pls-block-selected' : ''}`}
      onClick={onClick}
      title={`Block #${block.number}`}
    >
      <div className="pls-tile-number">#{block.number.toLocaleString()}</div>
      <div className="pls-tile-txs">{block.transactions.length} txs</div>
      <div className="pls-tile-bar-bg">
        <div className="pls-tile-bar-fill" style={{ width: `${gp}%` }} />
      </div>
      <div className="pls-tile-meta">
        <span>{gp}% gas</span>
        <span>{formatTimeAgo(block.timestamp)}</span>
      </div>
    </button>
  )
}

interface BlockDetailProps {
  block: Block
  onClose: () => void
}
function BlockDetail({ block, onClose }: BlockDetailProps) {
  const gp = gasPercent(block.gasUsed, block.gasLimit)
  const rows: [string, string][] = [
    ['Block #', block.number.toLocaleString()],
    ['Hash', shortHash(block.hash)],
    ['Parent', shortHash(block.parentHash)],
    ['Miner', shortHash(block.miner)],
    ['Transactions', block.transactions.length.toString()],
    ['Gas Used', `${Number(block.gasUsed).toLocaleString()} (${gp}%)`],
    ['Gas Limit', Number(block.gasLimit).toLocaleString()],
    ...(block.baseFeePerGas ? [['Base Fee', `${block.baseFeePerGas} Gwei`] as [string, string]] : []),
    ['Size', `${Number(block.size).toLocaleString()} bytes`],
    ['Time', new Date(block.timestamp * 1000).toLocaleString()],
  ]
  return (
    <div className="pls-detail-panel">
      <div className="pls-detail-header">
        <span className="pls-detail-title">Block #{block.number.toLocaleString()}</span>
        <button className="pls-detail-close" onClick={onClose}>✕</button>
      </div>
      <div className="pls-detail-rows">
        {rows.map(([k, v]) => (
          <div className="pls-detail-row" key={k}>
            <span className="pls-detail-key">{k}</span>
            <span className="pls-detail-val">{v}</span>
          </div>
        ))}
      </div>
      <div className="pls-detail-full-hash">
        <span className="pls-detail-key">Full Hash</span>
        <span className="pls-detail-hash-text">{block.hash}</span>
      </div>
    </div>
  )
}

// ─── Main Dashboard ───────────────────────────────────────────────────────────

export default function PulsechainDashboard() {
  const [blocks, setBlocks] = useState<Block[]>([])
  const [selected, setSelected] = useState<Block | null>(null)
  const [latestBlockNum, setLatestBlockNum] = useState<number | null>(null)
  const [tps, setTps] = useState<number | null>(null)
  const [avgGas, setAvgGas] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [newBlockNum, setNewBlockNum] = useState<number | null>(null)
  const prevLatestRef = useRef<number | null>(null)

  const fetchLatestBlocks = useCallback(async () => {
    try {
      const latestHex = await rpcCall<string>('eth_blockNumber', [])
      const latest = hexToNumber(latestHex)

      if (prevLatestRef.current === latest) return // no new block

      const start = Math.max(0, latest - BLOCK_HISTORY + 1)
      const nums = Array.from({ length: latest - start + 1 }, (_, i) => start + i)

      const rawBlocks = await Promise.all(
        nums.map(n => rpcCall<RpcBlock>('eth_getBlockByNumber', [`0x${n.toString(16)}`, false]))
      )

      const parsed = rawBlocks.filter(Boolean).map(parseBlock)
      parsed.sort((a, b) => b.number - a.number)

      setBlocks(parsed)
      setLatestBlockNum(latest)

      if (prevLatestRef.current !== null && latest > prevLatestRef.current) {
        setNewBlockNum(latest)
        setTimeout(() => setNewBlockNum(null), 1500)
      }
      prevLatestRef.current = latest

      // Compute avg TPS over last few blocks
      if (parsed.length >= 2) {
        const newest = parsed[0]
        const oldest = parsed[parsed.length - 1]
        const timeDiff = newest.timestamp - oldest.timestamp
        const totalTxs = parsed.reduce((s, b) => s + b.transactions.length, 0)
        if (timeDiff > 0) setTps(Math.round((totalTxs / timeDiff) * 10) / 10)
      }

      // avg base fee
      const fees = parsed.filter(b => b.baseFeePerGas).map(b => parseFloat(b.baseFeePerGas!))
      if (fees.length) {
        setAvgGas((fees.reduce((a, b) => a + b, 0) / fees.length).toFixed(2))
      }

      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'RPC error')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchLatestBlocks()
    const id = setInterval(fetchLatestBlocks, POLL_INTERVAL_MS)
    return () => clearInterval(id)
  }, [fetchLatestBlocks])

  const newestBlock = blocks[0]

  return (
    <div className="pls-dashboard">
      {/* ── Header ── */}
      <div className="pls-header">
        <div className="pls-header-logo">
          <span className="pls-pulse-dot" />
          <span className="pls-header-title">PulseChain Live</span>
        </div>
        <div className="pls-header-badge">Chain ID 369</div>
        {error && <div className="pls-error-pill">{error}</div>}
      </div>

      {/* ── Stats ── */}
      <div className="pls-stats-row">
        <StatCard
          label="Latest Block"
          value={latestBlockNum !== null ? `#${latestBlockNum.toLocaleString()}` : '…'}
          sub={newestBlock ? formatTimeAgo(newestBlock.timestamp) : undefined}
          pulse={newBlockNum !== null}
        />
        <StatCard
          label="Transactions"
          value={newestBlock ? newestBlock.transactions.length.toString() : '…'}
          sub="in latest block"
        />
        <StatCard
          label="Avg TPS"
          value={tps !== null ? tps.toFixed(1) : '…'}
          sub={`over last ${BLOCK_HISTORY} blocks`}
        />
        <StatCard
          label="Base Fee"
          value={avgGas ? `${avgGas} Gwei` : '…'}
          sub="avg last blocks"
        />
        <StatCard
          label="Gas Used"
          value={newestBlock ? `${gasPercent(newestBlock.gasUsed, newestBlock.gasLimit)}%` : '…'}
          sub="of limit"
        />
      </div>

      {/* ── Blockchain Visualizer ── */}
      <div className="pls-chain-section">
        <div className="pls-chain-label">Blockchain in Motion</div>
        {loading ? (
          <div className="pls-loading">
            <div className="pls-spinner" />
            <span>Connecting to PulseChain…</span>
          </div>
        ) : (
          <div className="pls-chain-track">
            <div className="pls-chain-connector-left" />
            <div className="pls-chain-blocks">
              {blocks.map((block) => (
                <BlockTile
                  key={block.number}
                  block={block}
                  isNew={block.number === newBlockNum}
                  isSelected={selected?.number === block.number}
                  onClick={() => setSelected(prev => prev?.number === block.number ? null : block)}
                />
              ))}
            </div>
            <div className="pls-chain-connector-right" />
            <div className="pls-chain-arrow">▶</div>
          </div>
        )}
      </div>

      {/* ── Detail Panel ── */}
      {selected && (
        <BlockDetail block={selected} onClose={() => setSelected(null)} />
      )}

      {/* ── Recent Blocks Table ── */}
      {!loading && blocks.length > 0 && (
        <div className="pls-table-section">
          <div className="pls-table-title">Recent Blocks</div>
          <div className="pls-table-wrap">
            <table className="pls-table">
              <thead>
                <tr>
                  <th>Block</th>
                  <th>Age</th>
                  <th>Txns</th>
                  <th>Gas Used</th>
                  <th>Gas Limit</th>
                  <th>Base Fee</th>
                  <th>Miner</th>
                </tr>
              </thead>
              <tbody>
                {blocks.map(block => (
                  <tr
                    key={block.number}
                    className={`pls-table-row${selected?.number === block.number ? ' pls-table-selected' : ''}${block.number === newBlockNum ? ' pls-table-new' : ''}`}
                    onClick={() => setSelected(prev => prev?.number === block.number ? null : block)}
                  >
                    <td className="pls-table-block-num">#{block.number.toLocaleString()}</td>
                    <td>{formatTimeAgo(block.timestamp)}</td>
                    <td className="pls-table-txs">{block.transactions.length}</td>
                    <td>
                      <div className="pls-table-gas-bar">
                        <div className="pls-table-gas-fill" style={{ width: `${gasPercent(block.gasUsed, block.gasLimit)}%` }} />
                        <span>{gasPercent(block.gasUsed, block.gasLimit)}%</span>
                      </div>
                    </td>
                    <td>{Number(block.gasLimit).toLocaleString()}</td>
                    <td>{block.baseFeePerGas ? `${block.baseFeePerGas} Gwei` : '—'}</td>
                    <td className="pls-table-miner">{shortHash(block.miner)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="pls-footer">
        Polling every {POLL_INTERVAL_MS / 1000}s · PulseChain Mainnet · RPC: {PULSECHAIN_RPC}
      </div>
    </div>
  )
}
