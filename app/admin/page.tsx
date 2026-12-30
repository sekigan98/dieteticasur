import Admin from '../../components/Admin';
import './admin.css';
import './editors.css';
import './workspace.css';
import './management.css';
import './presence.css';
export const metadata = {
  title:'Administración | Dietética Sur',
  robots:{index:false,follow:false},
  manifest:'/admin/manifest.webmanifest',
  appleWebApp:{capable:true,title:'Sur · Panel',statusBarStyle:'default'},
  icons:{icon:'/favicon.svg',apple:'/admin/icon-192.png'},
};
export default function AdminPage(){return <Admin/>;}
