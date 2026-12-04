import LeftPanel from '../components/LeftPanel'
import RightPanel from '../components/RightPanel'
import styles from './AuthPage.module.css'

export default function LoginPage() {
  return (
    <div className={styles.root}>
      <LeftPanel />
      <RightPanel />
    </div>
  )
}
