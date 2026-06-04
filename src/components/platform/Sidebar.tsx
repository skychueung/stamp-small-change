import { NavLink } from 'react-router';
import {
  Home,
  GitBranch,
  Dna,
  Target,
  Atom,
  FlaskConical,
  Hexagon,
  Trophy,
  Layers,
  Users,
  Mail,
  Plug,
  Activity,
  Briefcase,
  HeartPulse,
  ClipboardList,
  FolderOpen,
  Eye,
  FlaskConical as ResearcherIcon,
  Crown,
  Boxes,
} from 'lucide-react';
import { useLanguage } from '@/i18n/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { LanguageToggle } from './LanguageToggle';
import { TEXT } from '@/lib/platformText';
import styles from './Sidebar.module.css';

export function Sidebar() {
  const { t, isZh } = useLanguage();
  const { role, setRole, isAdmin } = useAuth();

  const NAV_ITEMS = [
    { key: 'home', label: TEXT.sidebar.navHome, href: '/', icon: Home },
    { key: 'pipeline', label: TEXT.sidebar.navPipeline, href: '/filter', icon: GitBranch },
    { key: 'target-protein', label: t.nav.targetProtein, href: '/target-protein', icon: Dna },
    { key: 'epitope-screening', label: t.nav.epitopeScreening, href: '/epitope-screening', icon: Target },
    { key: 'peptide-generation', label: t.nav.peptideGeneration, href: '/peptide-generation', icon: Atom },
    { key: 'peptide-optimization', label: t.nav.peptideOptimization, href: '/peptide-optimization', icon: FlaskConical },
    { key: 'stamp-hybrid-design', label: t.nav.stampHybridDesign, href: '/stamp-hybrid-design', icon: Dna },
    { key: 'structure-validation', label: t.nav.structureValidation, href: '/structure-validation', icon: Hexagon },
    { key: 'final-ranking', label: t.nav.finalRanking, href: '/final-ranking', icon: Trophy },
    { key: 'legacy-filter', label: t.nav.legacyFilter, href: '/filter', icon: Layers },
    { key: 'structure-viewer', label: t.nav.structureViewer, href: '/structure', icon: Hexagon },
    { key: 'lims-integration', label: 'LIMS / ELN', href: '/lims-integration', icon: Plug },
    { key: 'production-md', label: 'Production MD', href: '/production-md', icon: Activity },
    { key: 'batch-computation', label: 'Batch Computation', href: '/batch-computation', icon: Boxes },
    { key: 'job-center', label: 'Job Center', href: '/job-center', icon: Briefcase },
    { key: 'system-health', label: 'System Health', href: '/system-health', icon: HeartPulse },
    { key: 'audit-logs', label: 'Audit Logs', href: '/audit-logs', icon: ClipboardList, adminOnly: true },
    { key: 'file-manager', label: 'File Manager', href: '/file-manager', icon: FolderOpen },
    { key: 'team', label: TEXT.sidebar.navTeam, href: '/', icon: Users },
    { key: 'contact', label: TEXT.sidebar.navContact, href: '/', icon: Mail },
  ];

  return (
    <aside className={styles.sidebar}>
      <div className={styles.logoContainer}>
        <h1 className={styles.logoPrimary}>{TEXT.sidebar.logoPrimary}</h1>
        <p className={styles.logoSecondary}>{TEXT.sidebar.logoSecondary}</p>
        <h2 className={styles.logoTertiary}>{TEXT.sidebar.logoTertiary}</h2>
        <p className={styles.logoQuaternary}>{TEXT.sidebar.logoQuaternary}</p>
      </div>

      <nav className={styles.nav}>
        {NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin).map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.key}
              to={item.href}
              end={item.href === '/'}
              className={({ isActive }) =>
                `${styles.navLink} ${isActive ? styles.navLinkActive : ''}`
              }
            >
              <Icon className={styles.navIcon} />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="mt-auto px-4 pb-4 space-y-3">
        <div className="bg-white/5 rounded-lg p-2 border border-white/10">
          <p className="text-[10px] text-white/60 mb-1.5 font-medium">Role</p>
          <div className="flex gap-1">
            {(['viewer', 'researcher', 'admin'] as const).map((r) => (
              <button
                key={r}
                onClick={() => setRole(r)}
                className={`flex-1 flex items-center justify-center gap-1 py-1 rounded text-[10px] font-medium transition-colors ${
                  role === r
                    ? 'bg-xh-primary text-white'
                    : 'bg-white/10 text-white/70 hover:bg-white/20'
                }`}
                title={r}
              >
                {r === 'viewer' && <Eye className="w-3 h-3" />}
                {r === 'researcher' && <ResearcherIcon className="w-3 h-3" />}
                {r === 'admin' && <Crown className="w-3 h-3" />}
                <span className="hidden xl:inline capitalize">{r}</span>
              </button>
            ))}
          </div>
        </div>
        <LanguageToggle
          variant="outline"
          size="sm"
          className="w-full text-white border-white/20 hover:bg-white/10 hover:text-white"
        />
        <div className="bg-[#156B98]/20 rounded-lg p-3">
          <p className="text-[#156B98] text-xs font-medium">STAMP v1.2-fast</p>
          <p className="text-gray-500 text-[10px] mt-0.5">
            {isZh ? '表位引导靶向肽设计' : 'Epitope-guided targeting peptide design'}
          </p>
        </div>
        <p className="text-[#156B98] text-[10px] text-center font-medium leading-tight">
          {t.footer.disclaimer}
        </p>
      </div>
    </aside>
  );
}
