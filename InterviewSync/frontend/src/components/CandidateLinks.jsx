import { ExternalLink, Github, Linkedin, Code2, Globe } from 'lucide-react';

const LINK_CONFIG = [
  { key: 'linkedin', label: 'LinkedIn', icon: Linkedin },
  { key: 'leetcode', label: 'LeetCode', icon: Code2 },
  { key: 'github', label: 'GitHub', icon: Github },
  { key: 'portfolio', label: 'Live Project', icon: Globe },
];

export default function CandidateLinks({ links = {} }) {
  const populated = LINK_CONFIG.filter(({ key }) => Boolean(links?.[key]));

  if (populated.length === 0) {
    return <span className="text-xs text-slate-400">No portfolio links added</span>;
  }

  return (
    <div className="flex flex-wrap gap-2">
      {populated.map(({ key, label, icon: Icon }) => (
        <a
          key={key}
          href={links[key]}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700"
        >
          <Icon className="h-3.5 w-3.5" />
          {label}
          <ExternalLink className="h-3 w-3 opacity-60" />
        </a>
      ))}
    </div>
  );
}
