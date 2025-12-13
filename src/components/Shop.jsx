import React, { useState, useMemo } from 'react';
import { TERRITORY_SKINS, RACE_SKINS, NAMEPLATE_SKINS } from '../constants/skins';
import { userService } from '../services/userService';

const Shop = ({ user, userProfile, onBack, onProfileUpdate }) => {
  const [loadingSkin, setLoadingSkin] = useState(null);
  const [error, setError] = useState(null);
  const [activeCategory, setActiveCategory] = useState('territory');

  if (!user) {
    return (
      <div className="flex flex-col items-center justify-center h-screen bg-gray-900 text-white">
        <p className="mb-4 text-lg">Please sign in to access the shop.</p>
        <button onClick={onBack} className="px-6 py-2 bg-gray-800 rounded hover:bg-gray-700">Back</button>
      </div>
    );
  }

  const unlocked = new Set(userProfile?.unlockedSkins || []);
  const selected = userProfile?.selectedSkins || {
    territory: 'territory-default',
    race: 'race-default',
    nameplate: 'nameplate-default'
  };

  const handleBuy = async (skin) => {
    setError(null);
    setLoadingSkin(skin.id);
    try {
      await userService.purchaseSkin(user.uid, skin.id, skin.price);
      if (onProfileUpdate) await onProfileUpdate();
    } catch (e) {
      setError(e.message || 'Purchase failed');
    } finally {
      setLoadingSkin(null);
    }
  };

  const handleEquip = async (category, skinId) => {
    setError(null);
    setLoadingSkin(skinId);
    try {
      const nextSelected = { ...selected, [category]: skinId };
      await userService.setSelectedSkins(user.uid, nextSelected);
      if (onProfileUpdate) await onProfileUpdate();
    } catch (e) {
      setError(e.message || 'Equip failed');
    } finally {
      setLoadingSkin(null);
    }
  };

  const categoryCatalog = useMemo(() => ({
    territory: { title: 'Territory Skins', items: TERRITORY_SKINS },
    race: { title: 'Race Skins', items: RACE_SKINS },
    nameplate: { title: 'Nameplate Skins', items: NAMEPLATE_SKINS }
  }), []);

  const getPreviewStyle = (category, skinId) => {
    // Simple CSS-only previews (no assets)
    if (category === 'territory') {
      if (skinId.includes('lines')) {
        return { background: 'repeating-linear-gradient(135deg, #1f2937, #1f2937 8px, #2563eb 8px, #2563eb 12px)' };
      }
      if (skinId.includes('dots')) {
        return { background: 'radial-gradient(circle at 20% 20%, #60a5fa 8%, transparent 16%), radial-gradient(circle at 60% 50%, #a855f7 10%, transparent 18%), radial-gradient(circle at 80% 80%, #22c55e 7%, transparent 15%)', backgroundColor: '#0f172a' };
      }
      if (skinId.includes('bats')) {
        return { background: 'radial-gradient(circle at 30% 40%, rgba(0,0,0,0.35) 0 30%, transparent 40%), radial-gradient(circle at 70% 60%, rgba(0,0,0,0.35) 0 30%, transparent 40%)', backgroundColor: '#111827' };
      }
      return { background: 'linear-gradient(135deg, #0f172a, #111827)' };
    }
    if (category === 'race') {
      if (skinId.includes('aegis')) return { background: 'linear-gradient(135deg, #1f2937, #4b5563 45%, #9ca3af)' };
      if (skinId.includes('drake')) return { background: 'linear-gradient(135deg, #1f2937, #7f1d1d 45%, #f97316)' };
      if (skinId.includes('warden')) return { background: 'linear-gradient(135deg, #0f172a, #1d4ed8 45%, #7dd3fc)' };
      return { background: 'linear-gradient(135deg, #0f172a, #334155)' };
    }
    if (category === 'nameplate') {
      if (skinId.includes('carbon')) return { background: 'repeating-linear-gradient(45deg, #111827, #111827 6px, #0b1221 6px, #0b1221 12px)' };
      if (skinId.includes('brass')) return { background: 'linear-gradient(90deg, #1f1308, #b45309 40%, #fbbf24 60%, #1f1308)' };
      if (skinId.includes('holo')) return { background: 'linear-gradient(90deg, #3b82f6, #a855f7, #22c55e, #f59e0b)' };
      return { background: 'linear-gradient(90deg, #111827, #1f2937)' };
    }
    return { background: '#111827' };
  };

  const renderSection = (title, category, items) => (
    <div className="bg-gray-800/80 border border-gray-700 rounded-xl p-4">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-lg font-bold text-white">{title}</h3>
        <span className="text-xs text-gray-400">Equipped: {selected[category]}</span>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {items.map((skin) => {
          const owned = unlocked.has(skin.id) || skin.price === 0; // defaults are always owned
          const equipped = selected[category] === skin.id;
          return (
            <div
              key={skin.id}
              className={`p-3 rounded-lg border ${equipped ? 'border-blue-500 bg-blue-900/20' : 'border-gray-700 bg-gray-900/40'}`}
            >
              <div className="flex items-center gap-3">
                <div
                  className="w-16 h-16 rounded-lg border border-gray-700 shadow-inner"
                  style={getPreviewStyle(category, skin.id)}
                  aria-label={`${skin.name} preview`}
                ></div>
                <div className="flex-1">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="text-white font-bold">{skin.name}</div>
                      <div className="text-gray-400 text-sm">{skin.description}</div>
                    </div>
                    <div className="text-yellow-400 font-bold text-sm ml-2">
                      {skin.price === 0 ? 'FREE' : `${skin.price}g`}
                    </div>
                  </div>
                </div>
              </div>
              <div className="mt-3 flex gap-2">
                {owned ? (
                  <button
                    disabled={equipped || loadingSkin === skin.id}
                    onClick={() => handleEquip(category, skin.id)}
                    className={`flex-1 px-3 py-2 rounded-lg font-bold text-sm ${
                      equipped
                        ? 'bg-green-700 text-white cursor-default'
                        : 'bg-blue-600 hover:bg-blue-500 text-white'
                    }`}
                  >
                    {equipped ? 'Equipped' : loadingSkin === skin.id ? 'Equipping...' : 'Equip'}
                  </button>
                ) : (
                  <button
                    disabled={loadingSkin === skin.id || (userProfile?.gold || 0) < skin.price}
                    onClick={() => handleBuy(skin)}
                    className={`flex-1 px-3 py-2 rounded-lg font-bold text-sm ${
                      (userProfile?.gold || 0) < skin.price
                        ? 'bg-gray-700 text-gray-400 cursor-not-allowed'
                        : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                    }`}
                  >
                    {loadingSkin === skin.id ? 'Buying...' : 'Buy'}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="flex flex-col min-h-screen bg-gray-900 text-white relative overflow-y-auto">
      {/* Background Animation */}
      <div className="absolute inset-0 z-0 opacity-20 pointer-events-none">
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] bg-purple-600 rounded-full blur-[120px] animate-pulse"></div>
      </div>

      <div className="z-10 w-full max-w-5xl mx-auto px-4 py-8 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-4xl font-black tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-yellow-400 to-amber-600 drop-shadow-lg">
              COSMETIC SHOP
            </h1>
            <p className="text-gray-400 text-sm">Spend gold to unlock new looks.</p>
          </div>
          <div className="flex items-center gap-3">
            <div className="px-4 py-2 bg-gray-800 border border-gray-700 rounded-lg font-bold text-yellow-400">
              Gold: {userProfile?.gold ?? 0}
            </div>
            <button
              onClick={onBack}
              className="px-4 py-2 bg-gray-800 hover:bg-gray-700 rounded-lg font-bold"
            >
              Back
            </button>
          </div>
        </div>

        {error && (
          <div className="p-3 bg-red-900/50 border border-red-700 rounded text-red-200 text-sm">
            {error}
          </div>
        )}

        {/* Category selector */}
        <div className="flex flex-wrap gap-3">
          {['territory', 'race', 'nameplate'].map(cat => {
            const active = activeCategory === cat;
            const labels = { territory: 'Territory', race: 'Race', nameplate: 'Nameplate' };
            return (
              <button
                key={cat}
                onClick={() => setActiveCategory(cat)}
                className={`px-4 py-2 rounded-full font-bold text-sm border transition-all ${
                  active
                    ? 'bg-blue-600 border-blue-400 text-white shadow-[0_0_10px_rgba(59,130,246,0.4)] scale-105'
                    : 'bg-gray-800 border-gray-700 text-gray-300 hover:border-blue-500/50 hover:text-white'
                }`}
              >
                {labels[cat]}
              </button>
            );
          })}
        </div>

        {/* Active section with previews */}
        <div className="space-y-4">
          {renderSection(
            categoryCatalog[activeCategory].title,
            activeCategory,
            categoryCatalog[activeCategory].items
          )}
        </div>
      </div>
    </div>
  );
};

export default Shop;

