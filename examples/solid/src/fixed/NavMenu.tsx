import { For } from 'solid-js';
import styles from './NavMenu.module.css';

export default function NavMenu(props: { links: { href: string; label: string }[] }) {
  return (
    <nav>
      <ul class={styles.menu}>
        <For each={props.links}>
          {(link) => (
            <li>
              <a class={styles.link} href={link.href}>{link.label}</a>
            </li>
          )}
        </For>
      </ul>
    </nav>
  );
}
