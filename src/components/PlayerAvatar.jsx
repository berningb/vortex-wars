import React from 'react';
import { AVATARS } from '../account/catalog';

export default function PlayerAvatar({ account, id = account?.equipped?.avatar }) {
  const item = AVATARS.find(entry => entry.id === id);
  if (item?.cell == null) return <img className="player-avatar" src={account?.picture || '/races/specter.png'} alt="" />;
  return <span className="player-avatar" role="img" aria-label={item.name} style={{
    backgroundImage: 'url(/portraits.png)', backgroundSize: '300% 300%',
    backgroundPosition: (item.cell % 3) * 50 + '% ' + Math.floor(item.cell / 3) * 50 + '%'
  }}/>;
}
