import { useEffect, useState } from 'react';
import { MarkdownRenderer } from '../../../shared/ui';
import type { BidArchiveRecord } from '../../../shared/types/ipc';

type ArchiveSummary = Omit<BidArchiveRecord, 'markdown'>;

function BidArchivesPage() {
  const [archives, setArchives] = useState<ArchiveSummary[]>([]);
  const [selected, setSelected] = useState<BidArchiveRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;
    window.yibiao.bidArchives.list().then((items) => {
      if (mounted) setArchives(items);
    }).catch((cause) => {
      if (mounted) setError(cause instanceof Error ? cause.message : String(cause));
    }).finally(() => {
      if (mounted) setLoading(false);
    });
    return () => { mounted = false; };
  }, []);

  const open = async (id: string) => {
    try {
      setError('');
      setSelected(await window.yibiao.bidArchives.get(id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  return <div className="bid-archives-page">
    <header>
      <span className="section-kicker">标书生成 · 历史记录</span>
      <h2>标书存档</h2>
      <p>开始新项目时，已生成的技术标或商务标正文会自动保存在这里，供以后回看。</p>
    </header>
    {error && <p role="alert" className="bid-archives-error">{error}</p>}
    <div className="bid-archives-layout">
      <section className="panel bid-archives-list" aria-label="存档列表">
        <h3>历史标书</h3>
        {loading && <p>正在读取存档…</p>}
        {!loading && !archives.length && <p>暂无存档。完成标书并开始新项目后，记录会出现在这里。</p>}
        {archives.map((archive) => <button key={archive.id} type="button"
          className={`bid-archives-item${selected?.id === archive.id ? ' is-selected' : ''}`}
          onClick={() => void open(archive.id)}>
          <strong>{archive.projectName}</strong>
          <span>{archive.kind === 'technical' ? '技术标' : '商务标'} · {new Date(archive.createdAt).toLocaleString('zh-CN')}</span>
        </button>)}
      </section>
      <section className="panel bid-archives-preview" aria-label="存档正文">
        {selected ? <>
          <h3>{selected.projectName}</h3>
          <p>{selected.kind === 'technical' ? '技术标' : '商务标'} · {new Date(selected.createdAt).toLocaleString('zh-CN')} · 只读存档</p>
          <MarkdownRenderer allowRawHtml={false}>{selected.markdown}</MarkdownRenderer>
        </> : <p>选择一份存档查看正文。</p>}
      </section>
    </div>
  </div>;
}

export default BidArchivesPage;
