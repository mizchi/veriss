import * as styles from './Card.css';

export default function Card(props: { size: 'narrow' | 'wide' }) {
  return (
    <div className={styles.root}>
      <p>Title</p>
      <span className={styles.width[props.size]} />
    </div>
  );
}
