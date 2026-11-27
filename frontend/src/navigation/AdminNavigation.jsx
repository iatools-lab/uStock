import {NavLink} from 'react-router-dom';
import {Users,Network,Settings} from 'lucide-react';
export default function AdminNavigation(){return <nav className="sidebar__nav" aria-label="Administration">{[['/admin/users','Utilisateurs',Users],['/admin/hierarchie','Hiérarchie des agents',Network],['/admin','Périmètre d’analyse',Settings]].map(([to,label,Icon])=><NavLink key={to} end to={to} className={({isActive})=>'nav-item'+(isActive?' nav-item--active':'')}><Icon size={19}/><span>{label}</span></NavLink>)}</nav>;}
