import styles from './ProductCard.module.css';

export default function ProductCard(props: { name: string; price: string }) {
  return (
    <article class={styles.card}>
      <h3 class={styles.titel}>{props.name}</h3>
      <p class={styles.price}>{props.price}</p>
    </article>
  );
}
