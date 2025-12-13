import React, { useState, useEffect } from 'react';
import { updateProfile } from 'firebase/auth';
import { userService } from '../services/userService';
import { TERRITORY_SKINS, RACE_SKINS, NAMEPLATE_SKINS } from '../constants/skins';

const Profile = ({ user, userProfile, onBack, onProfileUpdate }) => {
  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [preferredColor, setPreferredColor] = useState(userProfile?.preferredColor || 1);
  const [selectedSkins, setSelectedSkins] = useState(
    userProfile?.selectedSkins || {
      territory: 'territory-default',
      race: 'race-default',
      nameplate: 'nameplate-default'
    }
  );
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  const [activeTab, setActiveTab] = useState('profile'); // 'profile' | 'collection'

  useEffect(() => {
    if (userProfile?.preferredColor) {
      setPreferredColor(userProfile.preferredColor);
    }
    if (userProfile?.selectedSkins) {
      setSelectedSkins(userProfile.selectedSkins);
    }
  }, [userProfile]);

  const handleSave = async () => {
    setSaving(true);
    setMessage(null);
    try {
      // Update Auth Profile (Display Name)
      if (user && displayName !== user.displayName) {
        await updateProfile(user, {
          displayName: displayName
        });
        await user.reload();
      }

      // Update Database Profile (Preferred Color, etc.)
      await userService.updateProfile(user.uid, {
        preferredColor: preferredColor,
        // Also save display name to DB for easier access if needed
        displayName: displayName 
      });

      setMessage({ type: 'success', text: 'Profile updated successfully!' });
      if (onProfileUpdate) {
        onProfileUpdate();
      }
    } catch (error) {
      console.error("Error updating profile:", error);
      setMessage({ type: 'error', text: 'Failed to update profile.' });
    } finally {
      setSaving(false);
    }
  };

  const handleEquipSkin = async (category, skinId) => {
    setSaving(true);
    setMessage(null);
    try {
      const nextSelected = { ...selectedSkins, [category]: skinId };
      await userService.setSelectedSkins(user.uid, nextSelected);
      setSelectedSkins(nextSelected);
      setMessage({ type: 'success', text: 'Skin equipped.' });
      if (onProfileUpdate) {
        onProfileUpdate();
      }
    } catch (error) {
      console.error("Error equipping skin:", error);
      setMessage({ type: 'error', text: 'Failed to equip skin.' });
    } finally {
      setSaving(false);
    }
  };

  const renderSkinPicker = (title, category, catalog) => {
    const unlocked = new Set(userProfile?.unlockedSkins || []);
    return (
      <div className="bg-gray-900 border border-gray-800 rounded-xl p-3 space-y-2">
        <div className="flex items-center justify-between">
          <div className="text-gray-200 font-bold">{title}</div>
          <div className="text-xs text-gray-500">Equipped: {selectedSkins[category]}</div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {catalog.filter(s => unlocked.has(s.id)).map((skin) => {
            const equipped = selectedSkins[category] === skin.id;
            return (
              <button
                key={skin.id}
                onClick={() => handleEquipSkin(category, skin.id)}
                disabled={equipped || saving}
                className={`
                  text-left p-3 rounded-lg border transition-all
                  ${equipped ? 'border-blue-500 bg-blue-900/30' : 'border-gray-700 bg-gray-800/50 hover:border-blue-500/50'}
                `}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="text-white font-semibold text-sm">{skin.name}</span>
                  {equipped && <span className="text-xs text-green-400 font-bold">EQUIPPED</span>}
                </div>
                <div className="text-xs text-gray-400">{skin.description}</div>
              </button>
            );
          })}
          {catalog.filter(s => unlocked.has(s.id)).length === 0 && (
            <div className="text-sm text-gray-500">No skins unlocked yet.</div>
          )}
        </div>
      </div>
    );
  };

  const colors = [
    { id: 1, hex: '#2563eb', name: 'Blue' },
    { id: 2, hex: '#dc2626', name: 'Red' },
    { id: 3, hex: '#16a34a', name: 'Green' },
    { id: 4, hex: '#9333ea', name: 'Purple' }
  ];

  return (
    <div className="flex flex-col items-center justify-center min-h-screen max-h-screen overflow-y-auto bg-gray-900 text-white relative">
      {/* Background Animation */}
      <div className="absolute inset-0 z-0 opacity-20 pointer-events-none">
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] bg-gray-600 rounded-full blur-[100px] animate-pulse"></div>
      </div>

      <div className="z-10 w-full max-w-4xl p-6">
        <div className="max-w-3xl mx-auto bg-gray-800/90 backdrop-blur-lg border border-gray-700 rounded-2xl shadow-2xl p-6 space-y-6">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <h1 className="text-3xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-purple-500">
              Profile
            </h1>
            <div className="flex gap-2 text-sm">
              <button
                onClick={() => setActiveTab('profile')}
                className={`px-4 py-2 rounded-lg font-bold border ${
                  activeTab === 'profile'
                    ? 'bg-blue-600 border-blue-400 text-white'
                    : 'bg-gray-800 border-gray-700 text-gray-300 hover:border-blue-500/50 hover:text-white'
                }`}
              >
                Profile
              </button>
              <button
                onClick={() => setActiveTab('collection')}
                className={`px-4 py-2 rounded-lg font-bold border ${
                  activeTab === 'collection'
                    ? 'bg-blue-600 border-blue-400 text-white'
                    : 'bg-gray-800 border-gray-700 text-gray-300 hover:border-blue-500/50 hover:text-white'
                }`}
              >
                Collection
              </button>
            </div>
          </div>

          {message && (
            <div className={`p-3 rounded text-center text-sm font-bold ${message.type === 'success' ? 'bg-green-900/50 text-green-300 border border-green-700' : 'bg-red-900/50 text-red-300 border border-red-700'}`}>
              {message.text}
            </div>
          )}

          {activeTab === 'profile' && (
            <div className="space-y-6">
              {/* Display Name */}
              <div>
                <label className="block text-gray-400 text-sm font-bold mb-2">
                  Display Name
                </label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full bg-gray-900 border border-gray-700 rounded-lg px-4 py-3 text-white focus:outline-none focus:border-blue-500 transition-colors"
                  placeholder="Enter your name"
                  maxLength={20}
                />
              </div>

              {/* Preferred Color */}
              <div>
                <label className="block text-gray-400 text-sm font-bold mb-2">
                  Preferred Color
                </label>
                <div className="flex justify-between gap-2 p-2 bg-gray-900 rounded-lg border border-gray-700">
                  {colors.map((color) => (
                    <button
                      key={color.id}
                      onClick={() => setPreferredColor(color.id)}
                      className={`
                        flex-1 h-12 rounded-md transition-all flex items-center justify-center relative
                        ${preferredColor === color.id ? 'ring-2 ring-white ring-offset-2 ring-offset-gray-900' : 'hover:opacity-80'}
                      `}
                      style={{ backgroundColor: color.hex }}
                      title={color.name}
                    >
                      {preferredColor === color.id && (
                        <span className="text-white font-bold drop-shadow-md">✓</span>
                      )}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-gray-500 mt-2">
                  This color will be automatically selected for you in games if available.
                </p>
              </div>

              {/* Stats Summary */}
              {userProfile && (
                <div className="pt-4 border-t border-gray-700">
                    <h3 className="text-gray-400 text-xs uppercase tracking-widest font-bold mb-3">Stats</h3>
                    <div className="grid grid-cols-3 gap-2">
                        <div className="bg-gray-700/50 p-2 rounded text-center">
                            <div className="text-yellow-500 font-bold text-lg">{userProfile.gold || 0}</div>
                            <div className="text-[10px] text-gray-400">GOLD</div>
                        </div>
                        <div className="bg-gray-700/50 p-2 rounded text-center">
                            <div className="text-white font-bold text-lg">{userProfile.gamesPlayed || 0}</div>
                            <div className="text-[10px] text-gray-400">PLAYED</div>
                        </div>
                        <div className="bg-gray-700/50 p-2 rounded text-center">
                            <div className="text-green-400 font-bold text-lg">{userProfile.gamesWon || 0}</div>
                            <div className="text-[10px] text-gray-400">WON</div>
                        </div>
                    </div>
                </div>
              )}

              {/* Actions */}
              <div className="flex gap-4 pt-2">
                <button
                  onClick={onBack}
                  className="flex-1 px-4 py-3 bg-gray-700 hover:bg-gray-600 text-gray-200 rounded-xl font-bold transition-colors"
                >
                  Back
                </button>
                <button
                  onClick={handleSave}
                  disabled={saving}
                  className={`
                    flex-1 px-4 py-3 rounded-xl font-bold text-white transition-all
                    ${saving 
                      ? 'bg-blue-800 cursor-not-allowed' 
                      : 'bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 shadow-lg hover:shadow-blue-500/25'
                    }
                  `}
                >
                  {saving ? 'Saving...' : 'Save Profile'}
                </button>
              </div>
            </div>
          )}

          {activeTab === 'collection' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-gray-200 font-bold text-lg">Collection</h2>
                <span className="text-xs text-gray-500">Equip any unlocked cosmetic</span>
              </div>
              {renderSkinPicker('Territory Skins', 'territory', TERRITORY_SKINS)}
              {renderSkinPicker('Race Skins', 'race', RACE_SKINS)}
              {renderSkinPicker('Nameplate Skins', 'nameplate', NAMEPLATE_SKINS)}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Profile;

