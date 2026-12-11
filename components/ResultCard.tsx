import React, { useRef, useState } from 'react';
import { AnalyzedPost, SaveStatus } from '../types';
import { AtSign, ExternalLink, Hash, MessageSquare, Monitor, Loader2, CheckCircle, AlertCircle, ClipboardPaste, Info, Sparkles } from 'lucide-react';
import { suggestKeywords } from '../services/geminiService';

interface ResultCardProps {
  data: AnalyzedPost;
  onUpdate: (data: AnalyzedPost) => void;
  onSave: () => void;
  onDiscard: () => void;
  saveStatus: SaveStatus;
  saveError?: string;
}

export const ResultCard: React.FC<ResultCardProps> = ({ data, onUpdate, onSave, onDiscard, saveStatus, saveError }) => {
  const contentRef = useRef<HTMLTextAreaElement>(null);
  const [pasteHint, setPasteHint] = useState('');
  const [suggesting, setSuggesting] = useState(false);
  const [suggestError, setSuggestError] = useState('');
  const hasContent = data.content.trim().length > 0;

  const handlePaste = async () => {
    setPasteHint('');
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (!text) {
        setPasteHint('Your clipboard is empty. Copy the post text first.');
        return;
      }
      const isPartial = data.contentStatus === 'partial';
      onUpdate({ ...data, content: text, contentStatus: 'ok' });
      if (isPartial) setPasteHint('Replaced the preview with your pasted text.');
    } catch {
      // Clipboard access can be refused (permissions, older browsers): fall back to manual paste.
      contentRef.current?.focus();
      setPasteHint('Long-press (or right-click) in the box and choose Paste.');
    }
  };

  const handleSuggest = async () => {
    setSuggesting(true);
    setSuggestError('');
    try {
      const keywords = await suggestKeywords(data.content);
      if (keywords.length) onUpdate({ ...data, keywords });
      else setSuggestError('No keywords suggested. Add them by hand.');
    } catch (e: any) {
      setSuggestError(e?.message || 'Could not suggest keywords.');
    } finally {
      setSuggesting(false);
    }
  };

  const handleKeywordChange = (index: number, value: string) => {
    const newKeywords = [...data.keywords];
    newKeywords[index] = value;
    onUpdate({ ...data, keywords: newKeywords });
  };

  const addKeyword = () => {
    onUpdate({ ...data, keywords: [...data.keywords, "new-tag"] });
  };

  const removeKeyword = (index: number) => {
    const newKeywords = data.keywords.filter((_, i) => i !== index);
    onUpdate({ ...data, keywords: newKeywords });
  };

  return (
    <div className="bg-white rounded-2xl shadow-xl overflow-hidden border border-gray-100 animate-fade-in-up">
      <div className="bg-gradient-to-r from-blue-600 to-indigo-600 p-4 px-6 flex justify-between items-center text-white">
        <div className="flex items-center gap-2">
          <Monitor size={18} className="text-blue-200" />
          <span className="font-semibold tracking-wide uppercase text-sm">Analyzed Result</span>
        </div>
        <a 
          href={data.originalLink} 
          target="_blank" 
          rel="noopener noreferrer"
          className="text-blue-100 hover:text-white transition-colors flex items-center gap-1 text-xs"
        >
          Open Link <ExternalLink size={12} />
        </a>
      </div>

      <div className="p-6 space-y-6">
        {/* Platform Input */}
        <div className="space-y-2">
          <label className="text-xs font-bold text-gray-500 uppercase tracking-wider flex items-center gap-2">
            <Monitor size={14} /> Platform
          </label>
          <input
            type="text"
            value={data.platform}
            onChange={(e) => onUpdate({ ...data, platform: e.target.value })}
            className="w-full p-2 bg-gray-50 border border-gray-200 rounded-md text-gray-800 font-medium focus:outline-none focus:border-blue-500 transition-colors"
          />
        </div>

        {/* User Input */}
        <div className="space-y-2">
          <label className="text-xs font-bold text-gray-500 uppercase tracking-wider flex items-center gap-2">
            <AtSign size={14} /> User
          </label>
          <input
            type="text"
            value={data.user}
            onChange={(e) => onUpdate({ ...data, user: e.target.value })}
            placeholder="@handle or page name"
            className="w-full p-2 bg-gray-50 border border-gray-200 rounded-md text-gray-800 font-medium focus:outline-none focus:border-blue-500 transition-colors"
          />
        </div>

        {/* Content Input */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-bold text-gray-500 uppercase tracking-wider flex items-center gap-2">
              <MessageSquare size={14} /> Content / Summary
            </label>
            <button
              type="button"
              onClick={handlePaste}
              className="flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-800 px-2 py-1 rounded-md hover:bg-blue-50 transition-colors"
            >
              <ClipboardPaste size={14} /> Paste
            </button>
          </div>

          {data.contentStatus === 'unavailable' && !hasContent && (
            <div className="flex gap-2 bg-amber-50 border border-amber-200 text-amber-800 text-sm rounded-md p-3">
              <Info size={16} className="shrink-0 mt-0.5" />
              <span>
                Couldn't read this post automatically ({data.platform !== 'Unknown' ? data.platform : 'this site'} blocks it).
                Open the post, copy its text, then tap <strong>Paste</strong>.
              </span>
            </div>
          )}
          {data.contentStatus === 'partial' && (
            <div className="flex gap-2 bg-amber-50 border border-amber-200 text-amber-800 text-sm rounded-md p-3">
              <Info size={16} className="shrink-0 mt-0.5" />
              <span>
                This may be only the start of the post. To save the full text, copy it from the post and tap <strong>Paste</strong>.
              </span>
            </div>
          )}

          <textarea
            ref={contentRef}
            value={data.content}
            onChange={(e) => onUpdate({ ...data, content: e.target.value })}
            placeholder="Paste the post text here"
            rows={4}
            className={`w-full p-3 bg-gray-50 border rounded-md text-gray-700 leading-relaxed focus:outline-none focus:border-blue-500 transition-colors resize-y ${
              data.contentStatus === 'unavailable' && !hasContent ? 'border-amber-300' : 'border-gray-200'
            }`}
          />
          {pasteHint && <p className="text-xs text-gray-500">{pasteHint}</p>}
        </div>

        {/* Keywords Input */}
        <div className="space-y-2">
          <label className="text-xs font-bold text-gray-500 uppercase tracking-wider flex items-center gap-2">
            <Hash size={14} /> Keywords
          </label>
          <div className="flex flex-wrap gap-2">
            {data.keywords.map((keyword, index) => (
              <div key={index} className="group relative flex items-center">
                <input
                  type="text"
                  value={keyword}
                  onChange={(e) => handleKeywordChange(index, e.target.value)}
                  className="bg-indigo-50 text-indigo-700 px-3 py-1.5 rounded-full text-sm font-medium border border-indigo-100 focus:outline-none focus:ring-2 focus:ring-indigo-300 w-32 transition-all"
                />
                <button
                  onClick={() => removeKeyword(index)}
                  className="absolute -top-1 -right-1 bg-red-500 text-white rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity shadow-sm"
                  title="Remove"
                >
                  <ExternalLink size={10} className="rotate-45" /> {/* Using as X icon */}
                </button>
              </div>
            ))}
            {hasContent && data.keywords.length === 0 && (
              <button
                type="button"
                onClick={handleSuggest}
                disabled={suggesting}
                className="px-3 py-1.5 rounded-full text-sm font-medium border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 transition-all flex items-center gap-1 disabled:opacity-60"
              >
                {suggesting ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                Suggest keywords
              </button>
            )}
            <button
              onClick={addKeyword}
              className="px-3 py-1.5 rounded-full text-sm font-medium border border-dashed border-gray-300 text-gray-400 hover:text-indigo-600 hover:border-indigo-300 transition-all flex items-center gap-1"
            >
              + Add
            </button>
          </div>
          {suggestError && <p className="text-xs text-red-600">{suggestError}</p>}
        </div>
      </div>

      {/* Action Bar */}
      <div className="bg-gray-50 p-4 px-6 flex justify-between items-center border-t border-gray-100">
        <button
          onClick={onDiscard}
          className="text-gray-500 hover:text-gray-700 font-medium text-sm px-4 py-2 rounded-lg hover:bg-gray-200 transition-colors"
          disabled={saveStatus === SaveStatus.SAVING}
        >
          Discard
        </button>
        
        <button
          onClick={onSave}
          disabled={!hasContent || saveStatus === SaveStatus.SAVING || saveStatus === SaveStatus.SUCCESS}
          title={hasContent ? undefined : 'Add the post text first'}
          className={`flex items-center gap-2 px-6 py-2.5 rounded-lg font-bold text-white shadow-md transition-all transform hover:-translate-y-0.5 disabled:opacity-70 disabled:cursor-not-allowed disabled:transform-none ${
            saveStatus === SaveStatus.SUCCESS ? 'bg-green-500' : 
            saveStatus === SaveStatus.ERROR ? 'bg-red-500' :
            'bg-blue-600 hover:bg-blue-700'
          }`}
        >
          {saveStatus === SaveStatus.SAVING && <Loader2 size={18} className="animate-spin" />}
          {saveStatus === SaveStatus.SUCCESS && <CheckCircle size={18} />}
          {saveStatus === SaveStatus.ERROR && <AlertCircle size={18} />}
          
          {saveStatus === SaveStatus.IDLE && "Save to Sheet"}
          {saveStatus === SaveStatus.SAVING && "Saving..."}
          {saveStatus === SaveStatus.SUCCESS && "Saved!"}
          {saveStatus === SaveStatus.ERROR && "Retry Save"}
        </button>
      </div>
      
      {saveStatus === SaveStatus.ERROR && (
        <div className="bg-red-50 text-red-600 text-xs text-center p-2">
           {saveError || "Failed to save. Check your Script URL configuration."}
        </div>
      )}
    </div>
  );
};
