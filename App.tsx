import React, { useState, useMemo, useRef, useEffect } from 'react';
import { 
  FileText, Image as ImageIcon, MessageSquare, 
  GitFork, User, Trash2, Plus, Download, Code,
  ChevronDown, ChevronUp, ArrowRight, X, Users,
  GripVertical, CircleUser, List
} from 'lucide-react';
import { ProjectData, ScriptLabel, ScriptBlock, BlockType, MenuChoice, CharacterDefinition } from './types';
import { generateRenPyCode } from './services/renpyGenerator';

// --- Components ---

const BlockIcon = ({ type }: { type: BlockType }) => {
  switch (type) {
    case 'scene': return <ImageIcon className="w-4 h-4 text-purple-600" />;
    case 'show': return <User className="w-4 h-4 text-blue-600" />;
    case 'hide': return <User className="w-4 h-4 text-red-500 opacity-50" />;
    case 'dialogue': return <MessageSquare className="w-4 h-4 text-green-600" />;
    case 'menu': return <GitFork className="w-4 h-4 text-yellow-600" />;
    case 'jump': return <ArrowRight className="w-4 h-4 text-orange-600" />;
    default: return <FileText className="w-4 h-4 text-gray-500" />;
  }
};

// --- Sub-components ---

interface SideImageInputProps {
    value: string | undefined;
    onChange: (val: string) => void;
    characterVar: string | undefined;
    inheritedValue: string;
    suggestions: string[];
}

const SideImageInput = ({ value, onChange, characterVar, inheritedValue, suggestions }: SideImageInputProps) => {
    const [isOpen, setIsOpen] = useState(false);
    
    // Simple filter for autocomplete behavior
    const filteredSuggestions = useMemo(() => {
        if (!value) return suggestions;
        return suggestions.filter(s => s.toLowerCase().includes(value.toLowerCase()));
    }, [suggestions, value]);

    // Show all suggestions on focus if empty, or filtered ones if typing
    const displaySuggestions = isOpen ? (value ? filteredSuggestions : suggestions) : [];

    return (
        <div className="w-28 shrink-0 relative group" title="头像/侧边栏表情 (Side Image)">
            <div className="absolute inset-y-0 left-0 pl-1 flex items-center pointer-events-none z-10">
                <CircleUser className={`w-3.5 h-3.5 ${value ? 'text-blue-500' : 'text-gray-300'}`} />
            </div>
            <input 
                className={`bg-transparent border-b border-gray-300 focus:border-blue-500 outline-none px-1 py-0.5 w-full pl-6 text-xs transition-colors font-medium truncate
                    ${value ? 'text-blue-600' : 'text-gray-400 placeholder-gray-400'}`}
                placeholder={inheritedValue ? `↪ ${inheritedValue}` : "表情..."}
                value={value || ''}
                onChange={(e) => {
                    onChange(e.target.value);
                    setIsOpen(true);
                }}
                onFocus={() => setIsOpen(true)}
                onBlur={() => setTimeout(() => setIsOpen(false), 200)}
            />
            
            {/* Custom Dropdown */}
            {isOpen && displaySuggestions.length > 0 && (
                <div className="absolute top-full left-0 w-full min-w-[140px] bg-white border border-gray-200 shadow-xl rounded-md mt-1 z-50 max-h-48 overflow-y-auto">
                    {displaySuggestions.map((suggestion) => (
                        <div 
                            key={suggestion}
                            className="px-3 py-2 text-xs text-gray-700 hover:bg-blue-50 hover:text-blue-600 cursor-pointer border-b border-gray-50 last:border-0"
                            onMouseDown={(e) => {
                                e.preventDefault(); // Prevent input blur so click registers
                                onChange(suggestion);
                                setIsOpen(false);
                            }}
                        >
                            {suggestion}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};


// --- Types for Timeline Logic ---

type CellState = 'none' | 'inherited' | 'explicit_show' | 'explicit_hide';

interface TimelineCell {
  status: CellState;
  expression: string;
  relatedBlockId: string | null;
  baseStateIsOnStage: boolean; // Tracks if character was visible before this cell's specific logic applied
}

interface TimelineRow {
  anchorBlockId: string;
  cells: Record<string, TimelineCell>;
}

// --- Initial Data ---

const INITIAL_PROJECT: ProjectData = {
  name: "我的视觉小说",
  activeLabelId: "start-label",
  characters: ["sylvie", "eileen"],
  characterDefinitions: [
      { id: 'def1', variable: 's', name: 'Sylvie', color: '#c8ffc8' },
      { id: 'def2', variable: 'm', name: 'Me', color: '#c8c8ff' }
  ],
  labels: [
    {
      id: "start-label",
      name: "start",
      blocks: [
        { id: "b1", type: "scene", image: "bg classroom" },
        { id: "b2", type: "show", image: "sylvie", expression: "smile" },
        { id: "b3", type: "dialogue", character: "s", sideImage: "smile", text: "你好！欢迎来到新学期。" },
        { id: "b4", type: "show", image: "sylvie", expression: "surprised" },
        { id: "b5", type: "dialogue", character: "s", sideImage: "surprised", text: "哎呀，你看起来有点不一样了。" },
        { id: "b6", type: "hide", image: "sylvie" },
        { id: "b7", type: "dialogue", character: "", text: "她转身离开了。" },
      ]
    }
  ]
};

// --- Main App ---

export default function App() {
  const [project, setProject] = useState<ProjectData>(INITIAL_PROJECT);
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [showCodePreview, setShowCodePreview] = useState(false);
  const [showAssetPreview, setShowAssetPreview] = useState(false);
  const [showCharManager, setShowCharManager] = useState(false);
  
  // Timeline editing state
  const [editingCell, setEditingCell] = useState<{ blockId: string, char: string } | null>(null);
  const [newCharName, setNewCharName] = useState("");
  const [isAddingChar, setIsAddingChar] = useState(false);
  const editInputRef = useRef<HTMLInputElement>(null);

  // Drag and Drop state
  const [draggedBlockId, setDraggedBlockId] = useState<string | null>(null);

  const activeLabel = project.labels.find(l => l.id === project.activeLabelId);

  // Focus input when editing starts
  useEffect(() => {
    if (editingCell && editInputRef.current) {
        editInputRef.current.focus();
    }
  }, [editingCell]);

  // --- Logic: Asset Extraction ---
  const assetRequirements = useMemo(() => {
      const backgrounds = new Set<string>();
      const sprites = new Set<string>();
      const sideImages = new Set<string>();

      const toFilename = (str: string) => str.trim().replace(/\s+/g, '_') + '.png';

      project.labels.forEach(label => {
          label.blocks.forEach(block => {
              // 1. Backgrounds
              if (block.type === 'scene' && block.image) {
                  // e.g. "bg classroom" -> "bg_classroom.png"
                  backgrounds.add(toFilename(block.image));
              }
              
              // 2. Sprites (Tachie)
              if (block.type === 'show' && block.image) {
                  let raw = block.image.trim();
                  if (block.expression) {
                      raw += ' ' + block.expression.trim();
                  }
                  // e.g. "sylvie smile" -> "sylvie_smile.png"
                  sprites.add(toFilename(raw));
              }

              // 3. Side Images (Faces)
              // RenPy logic: if character is 's', side image is 'image side s [attr]'
              if ((block.type === 'dialogue' || block.type === 'menu') && block.character && block.sideImage) {
                  // Use suffix '_side' instead of prefix 'side' to avoid keyword confusion
                  // e.g. "s smile side" -> "s_smile_side.png"
                  const raw = `${block.character} ${block.sideImage} side`;
                  sideImages.add(toFilename(raw));
              }
          });
      });

      return {
          backgrounds: Array.from(backgrounds).sort(),
          sprites: Array.from(sprites).sort(),
          sideImages: Array.from(sideImages).sort()
      };
  }, [project]);

  // --- Logic: Collect Side Image Suggestions ---
  // Returns a map of character variable -> array of unique side images used in the project
  const sideImageSuggestions = useMemo(() => {
    const map: Record<string, Set<string>> = {};
    project.labels.forEach(label => {
        label.blocks.forEach(block => {
            if (block.character && block.sideImage) {
                if (!map[block.character]) map[block.character] = new Set();
                map[block.character].add(block.sideImage);
            }
        });
    });
    // Convert sets to arrays
    const result: Record<string, string[]> = {};
    Object.keys(map).forEach(key => {
        result[key] = Array.from(map[key]).sort();
    });
    return result;
  }, [project]);

  // --- Logic: Calculate Inherited Side Image ---
  const getInheritedSideImage = (blockIndex: number, charVar: string | undefined): string => {
      if (!charVar || !activeLabel) return '';
      // Traverse backwards from the previous block
      for (let i = blockIndex - 1; i >= 0; i--) {
          const b = activeLabel.blocks[i];
          // If scene change, RenPy usually resets "show" layers, but side images are sticky to the Character object.
          // However, for best practices and our generator logic, we treat 'scene' as a soft reset state for cleanliness.
          if (b.type === 'scene') return '';

          if (b.character === charVar && b.sideImage) {
              return b.sideImage;
          }
      }
      return '';
  };


  // --- Logic: Group blocks into Rows (Anchors) ---
  const timelineRows = useMemo(() => {
    if (!activeLabel) return [];

    const rows: TimelineRow[] = [];
    let currentStage: Record<string, string | null> = {};

    for (let i = 0; i < activeLabel.blocks.length; i++) {
        const block = activeLabel.blocks[i];
        
        // 1. Update running state (currentStage) based on block effects
        if (block.type === 'scene') {
            currentStage = {};
        } else if (block.type === 'show' && block.image) {
            const char = block.image.split(' ')[0];
            currentStage[char] = block.expression || '(default)';
        } else if (block.type === 'hide' && block.image) {
             const char = block.image.split(' ')[0];
             currentStage[char] = null;
        }

        const isAnchor = ['dialogue', 'menu', 'scene', 'jump', 'python', 'label_call'].includes(block.type);

        if (isAnchor) {
            const rowCells: Record<string, TimelineCell> = {};
            
            project.characters.forEach(char => {
                let relatedBlockId: string | null = null;
                let explicitType: 'show' | 'hide' | null = null;
                let explicitExpr = "";

                // Look backwards from current anchor to find nearest explicit show/hide 
                // that happened AFTER the previous anchor.
                for (let j = i - 1; j >= 0; j--) {
                    const prev = activeLabel.blocks[j];
                    if (['dialogue', 'menu', 'scene', 'jump'].includes(prev.type)) break;
                    
                    if (prev.type === 'show' && prev.image === char) {
                        relatedBlockId = prev.id;
                        explicitType = 'show';
                        explicitExpr = prev.expression || '';
                        break;
                    }
                    if (prev.type === 'hide' && prev.image === char) {
                        relatedBlockId = prev.id;
                        explicitType = 'hide';
                        break;
                    }
                }

                const isVisible = currentStage[char] !== null && currentStage[char] !== undefined;
                
                let status: CellState = 'none';
                if (explicitType === 'show') status = 'explicit_show';
                else if (explicitType === 'hide') status = 'explicit_hide';
                else if (isVisible) status = 'inherited';

                rowCells[char] = {
                    status,
                    expression: explicitType === 'show' ? explicitExpr : (currentStage[char] || ''),
                    relatedBlockId,
                    baseStateIsOnStage: isVisible // Approximation
                };
            });

            rows.push({
                anchorBlockId: block.id,
                cells: rowCells
            });
        }
    }
    return rows;
  }, [activeLabel, project.characters]);


  // --- Logic: Timeline Interaction ---

  const handleCellClick = (anchorId: string, char: string, currentCell: TimelineCell) => {
      if (!activeLabel) return;
      if (editingCell) {
          setEditingCell(null); // Close editor if clicking elsewhere
          return;
      }

      const anchorIndex = activeLabel.blocks.findIndex(b => b.id === anchorId);
      if (anchorIndex === -1) return;

      let newBlocks = [...activeLabel.blocks];
      const isVisible = currentCell.status === 'explicit_show' || currentCell.status === 'inherited';

      if (!isVisible) {
          // TURN ON
          if (currentCell.status === 'explicit_hide' && currentCell.relatedBlockId) {
             // Was explicitly hidden, change that block to show
             newBlocks = newBlocks.map(b => b.id === currentCell.relatedBlockId ? { ...b, type: 'show', expression: '' } : b);
          } else {
             // Was not visible (none), insert Show
             const newBlock: ScriptBlock = { id: crypto.randomUUID(), type: 'show', image: char, expression: '' };
             const anchorBlock = activeLabel.blocks[anchorIndex];
             // If anchor is scene, show comes AFTER. Otherwise BEFORE (so it applies to this line).
             const insertIndex = anchorBlock.type === 'scene' ? anchorIndex + 1 : anchorIndex;
             newBlocks.splice(insertIndex, 0, newBlock);
          }
      } else {
          // TURN OFF
          if (currentCell.status === 'explicit_show' && currentCell.relatedBlockId) {
             // Was explicitly shown here.
             newBlocks = newBlocks.map(b => b.id === currentCell.relatedBlockId ? { ...b, type: 'hide', expression: undefined } : b);
          } else if (currentCell.status === 'inherited') {
             // Was inherited visible. Insert Hide.
             const newBlock: ScriptBlock = { id: crypto.randomUUID(), type: 'hide', image: char };
             newBlocks.splice(anchorIndex, 0, newBlock);
          }
      }

      setProject(prev => ({
          ...prev,
          labels: prev.labels.map(l => l.id === prev.activeLabelId ? { ...l, blocks: newBlocks } : l)
      }));
  };

  const handleCellDoubleClick = (anchorId: string, char: string, currentCell: TimelineCell) => {
      if (!activeLabel) return;
      
      if (currentCell.status === 'inherited') {
          // Convert inherited to explicit show to allow editing
          const anchorIndex = activeLabel.blocks.findIndex(b => b.id === anchorId);
          if (anchorIndex === -1) return;

          const newBlock: ScriptBlock = { 
              id: crypto.randomUUID(), 
              type: 'show', 
              image: char, 
              expression: currentCell.expression !== '(default)' ? currentCell.expression : '' 
          };
          
          const newBlocks = [...activeLabel.blocks];
          newBlocks.splice(anchorIndex, 0, newBlock); // Insert before anchor

          setProject(prev => ({
              ...prev,
              labels: prev.labels.map(l => l.id === prev.activeLabelId ? { ...l, blocks: newBlocks } : l)
          }));
          
          // Set editing immediately for the new block
          setEditingCell({ blockId: newBlock.id, char });

      } else if (currentCell.status === 'explicit_show' && currentCell.relatedBlockId) {
          setEditingCell({ blockId: currentCell.relatedBlockId, char });
      }
  };

  const submitCellEdit = () => {
      if (!editingCell || !editInputRef.current) return;
      const newVal = editInputRef.current.value;
      
      setProject(prev => ({
          ...prev,
          labels: prev.labels.map(l => {
              if (l.id !== prev.activeLabelId) return l;
              return {
                  ...l,
                  blocks: l.blocks.map(b => b.id === editingCell.blockId ? { ...b, expression: newVal } : b)
              };
          })
      }));
      setEditingCell(null);
  };
  
  const addTimelineCharacter = () => {
      if (newCharName && !project.characters.includes(newCharName)) {
          setProject(p => ({
              ...p,
              characters: [...p.characters, newCharName]
          }));
          setNewCharName("");
          setIsAddingChar(false);
      }
  };

  const removeCharacterColumn = (char: string) => {
      if (confirm(`移除 "${char}" 的列? (不会删除剧本中的内容)`)) {
          setProject(p => ({
              ...p,
              characters: p.characters.filter(c => c !== char)
          }));
      }
  };

  // --- Character Definition Logic ---
  const addCharacterDefinition = () => {
      const newDef: CharacterDefinition = {
          id: crypto.randomUUID(),
          name: 'New Character',
          variable: `c${project.characterDefinitions.length + 1}`,
          color: '#ffffff'
      };
      setProject(p => ({ ...p, characterDefinitions: [...p.characterDefinitions, newDef] }));
  };

  const updateCharacterDefinition = (id: string, updates: Partial<CharacterDefinition>) => {
      setProject(p => ({
          ...p,
          characterDefinitions: p.characterDefinitions.map(c => c.id === id ? { ...c, ...updates } : c)
      }));
  };

  const deleteCharacterDefinition = (id: string) => {
      if (confirm("Delete this character definition?")) {
          setProject(p => ({
            ...p,
            characterDefinitions: p.characterDefinitions.filter(c => c.id !== id)
        }));
      }
  };


  // --- Handlers (Generic) ---

  const updateLabelName = (id: string, newName: string) => {
    setProject(prev => ({
      ...prev,
      labels: prev.labels.map(l => l.id === id ? { ...l, name: newName } : l)
    }));
  };

  const addLabel = () => {
    const newId = crypto.randomUUID();
    const newLabel: ScriptLabel = {
      id: newId,
      name: `scene_${project.labels.length}`,
      blocks: []
    };
    setProject(prev => ({
      ...prev,
      labels: [...prev.labels, newLabel],
      activeLabelId: newId
    }));
  };

  const deleteLabel = (id: string) => {
    if (project.labels.length <= 1) return;
    setProject(prev => {
        const newLabels = prev.labels.filter(l => l.id !== id);
        return {
            ...prev,
            labels: newLabels,
            activeLabelId: prev.activeLabelId === id ? newLabels[0].id : prev.activeLabelId
        };
    });
  };

  const addBlock = (type: BlockType) => {
    if (!activeLabel) return;
    const newBlock: ScriptBlock = {
      id: crypto.randomUUID(),
      type,
      text: type === 'dialogue' ? '' : '',
      image: type === 'scene' ? 'bg ' : undefined,
      choices: type === 'menu' ? [] : undefined
    };
    
    let insertIndex = activeLabel.blocks.length;
    if (selectedBlockId) {
        const idx = activeLabel.blocks.findIndex(b => b.id === selectedBlockId);
        if (idx !== -1) insertIndex = idx + 1;
    }

    const newBlocks = [...activeLabel.blocks];
    newBlocks.splice(insertIndex, 0, newBlock);

    setProject(prev => ({
      ...prev,
      labels: prev.labels.map(l => {
        if (l.id === prev.activeLabelId) {
          return { ...l, blocks: newBlocks };
        }
        return l;
      })
    }));
    setSelectedBlockId(newBlock.id);
  };

  const updateBlock = (blockId: string, updates: Partial<ScriptBlock>) => {
    setProject(prev => ({
      ...prev,
      labels: prev.labels.map(l => {
        if (l.id === prev.activeLabelId) {
          return {
            ...l,
            blocks: l.blocks.map(b => b.id === blockId ? { ...b, ...updates } : b)
          };
        }
        return l;
      })
    }));
  };

  const deleteBlock = (blockId: string) => {
    setProject(prev => ({
      ...prev,
      labels: prev.labels.map(l => {
        if (l.id === prev.activeLabelId) {
          return {
            ...l,
            blocks: l.blocks.filter(b => b.id !== blockId)
          };
        }
        return l;
      })
    }));
    if (selectedBlockId === blockId) setSelectedBlockId(null);
  };

  const moveBlock = (blockId: string, direction: 'up' | 'down') => {
    if (!activeLabel) return;
    const index = activeLabel.blocks.findIndex(b => b.id === blockId);
    if (index === -1) return;
    if (direction === 'up' && index === 0) return;
    if (direction === 'down' && index === activeLabel.blocks.length - 1) return;

    const newBlocks = [...activeLabel.blocks];
    const swapIndex = direction === 'up' ? index - 1 : index + 1;
    [newBlocks[index], newBlocks[swapIndex]] = [newBlocks[swapIndex], newBlocks[index]];

    setProject(prev => ({
      ...prev,
      labels: prev.labels.map(l => l.id === prev.activeLabelId ? { ...l, blocks: newBlocks } : l)
    }));
  };

  // --- Drag and Drop Logic ---

  const handleDragStart = (e: React.DragEvent, blockId: string) => {
    setDraggedBlockId(blockId);
    e.dataTransfer.effectAllowed = 'move';
    // Transparent ghost image if needed, but default is usually fine
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  };

  const handleDrop = (e: React.DragEvent, targetBlockId: string) => {
    e.preventDefault();
    if (!draggedBlockId || !activeLabel || draggedBlockId === targetBlockId) {
        setDraggedBlockId(null);
        return;
    }

    const blocks = [...activeLabel.blocks];
    const dragIndex = blocks.findIndex(b => b.id === draggedBlockId);
    const hoverIndex = blocks.findIndex(b => b.id === targetBlockId);

    if (dragIndex === -1 || hoverIndex === -1) return;

    // Remove the dragged block
    const [draggedBlock] = blocks.splice(dragIndex, 1);
    // Insert it at the new position
    blocks.splice(hoverIndex, 0, draggedBlock);

    setProject(prev => ({
      ...prev,
      labels: prev.labels.map(l => l.id === prev.activeLabelId ? { ...l, blocks } : l)
    }));

    setDraggedBlockId(null);
  };


  const exportCode = () => {
    const code = generateRenPyCode(project);
    const blob = new Blob([code], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'script.rpy';
    a.click();
    URL.revokeObjectURL(url);
  };


  // --- Inline Editors ---

  const renderInlineEditor = (block: ScriptBlock) => {
    const commonInputClass = "bg-transparent border-b border-gray-300 focus:border-blue-500 outline-none px-1 py-0.5 text-sm transition-colors text-gray-700 placeholder-gray-300";
    
    // Calculate index for inheritance logic
    const blockIndex = activeLabel?.blocks.findIndex(b => b.id === block.id) ?? -1;
    const inheritedSideImage = getInheritedSideImage(blockIndex, block.character);
    const suggestions = block.character ? (sideImageSuggestions[block.character] || []) : [];

    switch(block.type) {
      case 'dialogue':
        return (
          <div className="flex gap-2 w-full items-start">
             <div className="w-32 shrink-0">
                <select 
                    className={`${commonInputClass} w-full font-bold text-blue-700`}
                    value={block.character || ''}
                    onChange={(e) => updateBlock(block.id, { character: e.target.value })}
                >
                    <option value="">(旁白/无名)</option>
                    {project.characterDefinitions.map(def => (
                        <option key={def.id} value={def.variable}>{def.name} ({def.variable})</option>
                    ))}
                </select>
             </div>

             {/* Side Image / Avatar Input using Datalist */}
             <SideImageInput 
                value={block.sideImage}
                onChange={(val) => updateBlock(block.id, { sideImage: val })}
                characterVar={block.character}
                inheritedValue={inheritedSideImage}
                suggestions={suggestions}
             />

             <textarea 
                className={`${commonInputClass} flex-1 resize-none h-full min-h-[24px] overflow-hidden`}
                placeholder="在这里输入台词..."
                rows={1}
                style={{ height: 'auto' }}
                onInput={(e) => {
                    e.currentTarget.style.height = 'auto';
                    e.currentTarget.style.height = e.currentTarget.scrollHeight + 'px';
                }}
                value={block.text || ''}
                onChange={(e) => updateBlock(block.id, { text: e.target.value })}
             />
          </div>
        );
      case 'scene':
        return (
          <div className="flex gap-2 items-center text-sm">
             <span className="text-gray-500 font-medium">设置背景:</span>
             <input 
                className={`${commonInputClass} w-64`}
                placeholder="背景图片名 (如 bg room)"
                value={block.image || ''}
                onChange={(e) => updateBlock(block.id, { image: e.target.value })}
             />
          </div>
        );
      case 'jump':
        return (
            <div className="flex gap-2 items-center text-sm">
             <span className="text-gray-500">跳转到:</span>
             <select 
                 value={block.target || ''} 
                 onChange={(e) => updateBlock(block.id, { target: e.target.value })}
                 className={`${commonInputClass} w-48`}
             >
                  <option value="">-- 选择标签 --</option>
                  {project.labels.map(l => (
                      <option key={l.id} value={l.name}>{l.name}</option>
                  ))}
             </select>
          </div>
        );
      case 'menu':
        return (
           <div className="w-full space-y-3">
              {/* Menu Prompt Section */}
              <div className="flex gap-2 w-full items-start border-b border-gray-100 pb-2">
                 <div className="w-32 shrink-0">
                     <select 
                        className={`${commonInputClass} w-full font-bold text-blue-700`}
                        value={block.character || ''}
                        onChange={(e) => updateBlock(block.id, { character: e.target.value })}
                    >
                        <option value="">(无名提示)</option>
                        {project.characterDefinitions.map(def => (
                            <option key={def.id} value={def.variable}>{def.name} ({def.variable})</option>
                        ))}
                    </select>
                 </div>
                 
                 {/* Menu Side Image */}
                 <SideImageInput 
                    value={block.sideImage}
                    onChange={(val) => updateBlock(block.id, { sideImage: val })}
                    characterVar={block.character}
                    inheritedValue={inheritedSideImage}
                    suggestions={suggestions}
                 />

                 <textarea 
                    className={`${commonInputClass} flex-1 resize-none h-full min-h-[24px] overflow-hidden`}
                    placeholder="菜单提示语 (例如: 该往哪边走？)..."
                    rows={1}
                    style={{ height: 'auto' }}
                    onInput={(e) => {
                        e.currentTarget.style.height = 'auto';
                        e.currentTarget.style.height = e.currentTarget.scrollHeight + 'px';
                    }}
                    value={block.text || ''}
                    onChange={(e) => updateBlock(block.id, { text: e.target.value })}
                 />
              </div>

              {/* Choices Section */}
              <div className="space-y-2 pl-2 border-l-2 border-yellow-100">
                  {block.choices?.map((choice, idx) => (
                      <div key={choice.id} className="flex gap-2 items-center">
                          <GitFork className="w-3 h-3 text-gray-400" />
                          <input 
                            className={`${commonInputClass} flex-1`}
                            placeholder="选项文本"
                            value={choice.text}
                            onChange={(e) => {
                                const newChoices = [...(block.choices || [])];
                                newChoices[idx].text = e.target.value;
                                updateBlock(block.id, { choices: newChoices });
                            }}
                          />
                           <span className="text-xs text-gray-400">→</span>
                           <select 
                                value={choice.jumpLabel}
                                onChange={(e) => {
                                    const newChoices = [...(block.choices || [])];
                                    newChoices[idx].jumpLabel = e.target.value;
                                    updateBlock(block.id, { choices: newChoices });
                                }}
                                className={`${commonInputClass} w-32 text-xs`}
                            >
                                <option value="">(跳转...)</option>
                                {project.labels.map(l => (
                                    <option key={l.id} value={l.name}>{l.name}</option>
                                ))}
                            </select>
                             <button 
                                onClick={() => {
                                    const newChoices = (block.choices || []).filter(c => c.id !== choice.id);
                                    updateBlock(block.id, { choices: newChoices });
                                }}
                                className="text-gray-400 hover:text-red-500"
                            >
                                <X className="w-3 h-3" />
                            </button>
                      </div>
                  ))}
                  <button 
                    onClick={() => {
                        const newChoice: MenuChoice = { id: crypto.randomUUID(), text: '', jumpLabel: '' };
                        updateBlock(block.id, { choices: [...(block.choices || []), newChoice] });
                    }}
                    className="text-xs text-blue-500 hover:underline px-1"
                  >
                    + 添加选项
                  </button>
              </div>
           </div>
        );
      default:
        return <span className="text-gray-400 text-sm">此块不支持快速编辑</span>;
    }
  }

  return (
    <div className="flex h-screen w-full bg-gray-50 text-gray-900 font-sans selection:bg-blue-200">
      
      {/* Sidebar: Labels */}
      <div className="w-56 border-r border-gray-200 flex flex-col bg-white shrink-0 z-20 shadow-sm">
        <div className="p-4 border-b border-gray-200">
            <h1 className="font-bold text-lg text-gray-800 tracking-tight">RenPy 编辑器</h1>
        </div>
        
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
            <div className="px-2 py-2 text-xs font-semibold text-gray-400 uppercase tracking-wider flex justify-between items-center">
                <span>剧本标签</span>
                <button onClick={addLabel} className="hover:text-blue-600 transition-colors"><Plus className="w-4 h-4" /></button>
            </div>
            {project.labels.map(label => (
                <div 
                    key={label.id}
                    className={`group flex items-center justify-between px-3 py-2 rounded cursor-pointer transition-colors ${
                        project.activeLabelId === label.id ? 'bg-blue-50 text-blue-700 font-medium' : 'hover:bg-gray-100 text-gray-600'
                    }`}
                    onClick={() => setProject(p => ({ ...p, activeLabelId: label.id }))}
                >
                   <input 
                        className="bg-transparent border-none outline-none w-full text-sm truncate"
                        value={label.name}
                        onChange={(e) => updateLabelName(label.id, e.target.value)}
                        onClick={(e) => e.stopPropagation()}
                   />
                   {label.name !== 'start' && (
                       <button onClick={(e) => { e.stopPropagation(); deleteLabel(label.id); }} className="opacity-0 group-hover:opacity-100 text-gray-400 hover:text-red-500">
                           <Trash2 className="w-3 h-3" />
                       </button>
                   )}
                </div>
            ))}
        </div>
        
        <div className="p-4 border-t border-gray-200 space-y-2">
            <button 
                onClick={() => setShowCharManager(true)}
                className="w-full flex items-center justify-center gap-2 bg-white hover:bg-blue-50 border border-blue-200 text-blue-700 py-2 rounded text-sm transition-all"
            >
                <Users className="w-4 h-4" />
                角色定义
            </button>
            <button 
                onClick={() => setShowAssetPreview(true)}
                className="w-full flex items-center justify-center gap-2 bg-white hover:bg-purple-50 border border-purple-200 text-purple-700 py-2 rounded text-sm transition-all"
            >
                <List className="w-4 h-4" />
                图片资源
            </button>
            <button 
                onClick={exportCode}
                className="w-full flex items-center justify-center gap-2 bg-gray-50 hover:bg-gray-100 border border-gray-200 text-gray-700 py-2 rounded text-sm transition-all"
            >
                <Download className="w-4 h-4" />
                导出脚本
            </button>
             <button 
                onClick={() => setShowCodePreview(!showCodePreview)}
                className="w-full flex items-center justify-center gap-2 bg-gray-50 hover:bg-gray-100 border border-gray-200 text-gray-700 py-2 rounded text-sm transition-all"
            >
                <Code className="w-4 h-4" />
                代码预览
            </button>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 relative">
        {/* Toolbar */}
        <div className="h-14 border-b border-gray-200 flex items-center px-6 gap-3 bg-white/90 backdrop-blur z-20 shrink-0">
             <span className="text-xs font-bold text-gray-400 uppercase tracking-wider mr-2">添加内容:</span>
            <button onClick={() => addBlock('dialogue')} className="flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-gray-50 rounded-full text-xs font-medium transition-colors border border-gray-200 text-gray-700 shadow-sm hover:shadow">
                <MessageSquare className="w-3.5 h-3.5 text-green-600" /> 对话
            </button>
            <button onClick={() => addBlock('scene')} className="flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-gray-50 rounded-full text-xs font-medium transition-colors border border-gray-200 text-gray-700 shadow-sm hover:shadow">
                <ImageIcon className="w-3.5 h-3.5 text-purple-600" /> 背景
            </button>
            <button onClick={() => addBlock('menu')} className="flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-gray-50 rounded-full text-xs font-medium transition-colors border border-gray-200 text-gray-700 shadow-sm hover:shadow">
                <GitFork className="w-3.5 h-3.5 text-yellow-600" /> 分支
            </button>
             <button onClick={() => addBlock('jump')} className="flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-gray-50 rounded-full text-xs font-medium transition-colors border border-gray-200 text-gray-700 shadow-sm hover:shadow">
                <ArrowRight className="w-3.5 h-3.5 text-orange-600" /> 跳转
            </button>
        </div>

        {/* Unified Table Scroll Container */}
        <div className="flex-1 overflow-auto bg-gray-50/50">
            {/* Wrapper that ensures content is at least full width (to avoid empty space on right) but grows if content is wider */}
            <div className="min-w-full w-fit flex flex-col">
                
                {/* Unified Header */}
                <div className="flex sticky top-0 z-30 bg-gray-100 border-b border-gray-200 shadow-sm w-full">
                    {/* Corner / Script Header - Adaptive Width */}
                    <div className="flex-1 min-w-[450px] sticky left-0 z-40 bg-gray-100 border-r border-gray-200 p-2 flex items-center">
                        <span className="text-xs font-bold text-gray-400 uppercase tracking-wider ml-4">剧本编辑器</span>
                    </div>
                    {/* Timeline Headers - Fixed/Intrinsic Width */}
                    <div className="shrink-0 flex">
                         <div className="w-12 shrink-0 border-r border-gray-200/50"></div> {/* Spacer */}
                         {project.characters.map((char, idx) => (
                             <div key={char} className="w-24 shrink-0 p-2 relative group border-r border-gray-200/50 flex flex-col justify-center">
                                 <div className="bg-white border border-gray-300 rounded text-xs font-bold text-gray-700 text-center py-1.5 truncate shadow-sm">
                                     {char}
                                 </div>
                                 <button 
                                    onClick={() => removeCharacterColumn(char)}
                                    className="absolute top-1 right-1 bg-gray-200 rounded-full p-0.5 opacity-0 group-hover:opacity-100 hover:bg-red-200 hover:text-red-600 transition-all z-10"
                                 >
                                     <X className="w-2 h-2" />
                                 </button>
                             </div>
                         ))}
                         {/* Add Character Column Button */}
                         <div className="w-12 shrink-0 flex items-center justify-center p-2">
                             {isAddingChar ? (
                                 <div className="flex items-center bg-white rounded border border-blue-300 shadow-sm absolute z-50">
                                     <input 
                                        className="w-20 text-xs px-2 py-1 outline-none" 
                                        placeholder="ID..." 
                                        autoFocus
                                        value={newCharName}
                                        onChange={e => setNewCharName(e.target.value)}
                                        onKeyDown={e => e.key === 'Enter' && addTimelineCharacter()}
                                        onBlur={() => !newCharName && setIsAddingChar(false)}
                                     />
                                     <button onMouseDown={addTimelineCharacter} className="p-1 hover:bg-blue-50 text-blue-600"><Plus className="w-3 h-3" /></button>
                                 </div>
                             ) : (
                                 <button 
                                    onClick={() => setIsAddingChar(true)}
                                    className="w-8 h-8 rounded-full bg-white border border-gray-300 hover:border-blue-400 hover:text-blue-500 flex items-center justify-center transition-all shadow-sm text-gray-400"
                                    title="添加角色列"
                                >
                                     <Plus className="w-4 h-4" />
                                 </button>
                             )}
                         </div>
                    </div>
                </div>

                {/* Rows */}
                {activeLabel && activeLabel.blocks.length === 0 && (
                    <div className="p-10 text-center text-gray-400">
                        当前标签为空，请添加内容。
                    </div>
                )}

                {timelineRows.map((row, index) => {
                    const block = activeLabel?.blocks.find(b => b.id === row.anchorBlockId);
                    if (!block) return null;
                    const isDragging = draggedBlockId === block.id;
                    
                    return (
                        <div 
                            key={block.id} 
                            className={`flex w-full group border-b border-gray-100 transition-colors ${isDragging ? 'opacity-40 bg-blue-50' : 'hover:bg-gray-50/50'}`}
                            onDragOver={handleDragOver}
                            onDrop={(e) => handleDrop(e, block.id)}
                        >
                            
                            {/* Left: Script Block (Sticky & Adaptive) */}
                            <div className="flex-1 min-w-[450px] sticky left-0 z-20 bg-white border-r border-gray-200 flex flex-col justify-center min-h-[80px]">
                                <div 
                                    className={`
                                        flex gap-4 p-4 transition-all h-full items-start
                                        ${selectedBlockId === block.id ? 'bg-blue-50/30' : ''}
                                    `}
                                    onClick={() => setSelectedBlockId(block.id)}
                                >
                                    {/* Drag Handle & Index */}
                                    <div 
                                        className="flex flex-col items-center gap-1 pt-1.5 text-gray-300 w-6 shrink-0 cursor-grab active:cursor-grabbing hover:text-gray-500"
                                        draggable
                                        onDragStart={(e) => handleDragStart(e, block.id)}
                                    >
                                        <GripVertical className="w-4 h-4" />
                                        <span className="text-xs font-mono font-medium">{index + 1}</span>
                                    </div>

                                    <div className="pt-1.5 shrink-0" title={block.type}>
                                        <BlockIcon type={block.type} />
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        {renderInlineEditor(block)}
                                    </div>
                                    <div className="pt-1.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                                        <button 
                                            onClick={(e) => { e.stopPropagation(); deleteBlock(block.id); }} 
                                            className="text-gray-300 hover:text-red-500 transition-colors p-1"
                                        >
                                            <Trash2 className="w-4 h-4" />
                                        </button>
                                    </div>
                                </div>
                            </div>

                            {/* Right: Timeline Cells (Fixed Width) */}
                            <div className="shrink-0 flex items-stretch bg-gray-50/30">
                                <div className="w-12 shrink-0 border-r border-gray-200/50"></div> {/* Spacer */}
                                {project.characters.map((char, charIdx) => {
                                    const cell = row.cells[char] || { status: 'none', expression: '' };
                                    const isEditing = editingCell?.blockId && editingCell?.char === char && 
                                        (cell.relatedBlockId === editingCell.blockId || (cell.status === 'inherited' && editingCell.blockId)); // Simple check

                                    // Determine visual style based on character index for distinct colors
                                    const baseColor = [
                                        'bg-red-500', 'bg-orange-500', 'bg-amber-500', 
                                        'bg-green-500', 'bg-emerald-500', 'bg-teal-500', 
                                        'bg-cyan-500', 'bg-blue-500', 'bg-indigo-500', 
                                        'bg-violet-500', 'bg-purple-500', 'bg-fuchsia-500', 
                                        'bg-pink-500', 'bg-rose-500'
                                    ][charIdx % 14];

                                    const isVisible = cell.status === 'explicit_show' || cell.status === 'inherited';

                                    let cellClass = "bg-transparent";
                                    let borderClass = "border-r border-gray-200/50";
                                    let textClass = "text-gray-400";
                                    
                                    if (isVisible) {
                                         cellClass = baseColor;
                                         textClass = "text-white font-medium shadow-sm";
                                         
                                         // Highlight start point/changes
                                         if (cell.status === 'explicit_show') {
                                             cellClass += " border-l-4 border-white/50"; 
                                         }
                                    }

                                    return (
                                        <div 
                                            key={char} 
                                            className={`w-24 shrink-0 ${borderClass} relative flex items-center justify-center cursor-pointer transition-colors hover:brightness-110 select-none ${cellClass}`}
                                            onClick={() => handleCellClick(row.anchorBlockId, char, cell)}
                                            onDoubleClick={() => handleCellDoubleClick(row.anchorBlockId, char, cell)}
                                            title={cell.status === 'none' ? '点击显示' : '双击编辑表情，点击隐藏'}
                                        >
                                            {/* Editing Overlay */}
                                            {editingCell?.char === char && 
                                             (editingCell.blockId === cell.relatedBlockId) ? (
                                                <input 
                                                    ref={editInputRef}
                                                    className="w-20 text-xs px-1 py-0.5 rounded shadow-sm text-black text-center outline-none border-2 border-blue-400"
                                                    defaultValue={cell.expression}
                                                    onBlur={submitCellEdit}
                                                    onKeyDown={(e) => e.key === 'Enter' && submitCellEdit()}
                                                    onClick={(e) => e.stopPropagation()}
                                                />
                                            ) : (
                                                <span className={`text-[10px] truncate max-w-[90%] px-1 ${textClass}`}>
                                                    {cell.expression === '(default)' && cell.status !== 'explicit_show' ? '' : cell.expression}
                                                </span>
                                            )}
                                        </div>
                                    );
                                })}
                                {/* Spacer to balance header Add Button */}
                                <div className="w-12 shrink-0 border-l border-transparent"></div>
                            </div>

                        </div>
                    );
                })}

            </div>
        </div>

        {/* Character Manager Overlay */}
        {showCharManager && (
            <div className="absolute inset-0 bg-black/20 backdrop-blur-sm z-50 flex items-center justify-center">
                <div className="bg-white rounded-lg shadow-xl w-full max-w-2xl flex flex-col max-h-[80vh]">
                    <div className="p-4 border-b border-gray-200 flex justify-between items-center">
                        <h2 className="text-lg font-bold text-gray-800">角色定义</h2>
                        <button onClick={() => setShowCharManager(false)} className="text-gray-500 hover:text-gray-800"><X className="w-5 h-5"/></button>
                    </div>
                    <div className="flex-1 overflow-auto p-4 space-y-2 bg-gray-50">
                        <div className="grid grid-cols-12 gap-2 px-2 py-1 text-xs font-semibold text-gray-500 uppercase">
                            <div className="col-span-2">变量名</div>
                            <div className="col-span-5">显示名称</div>
                            <div className="col-span-4">颜色</div>
                            <div className="col-span-1"></div>
                        </div>
                        {project.characterDefinitions.map(def => (
                            <div key={def.id} className="grid grid-cols-12 gap-2 items-center bg-white p-2 rounded shadow-sm border border-gray-200">
                                <div className="col-span-2">
                                    <input 
                                        className="w-full bg-gray-50 border border-gray-300 rounded px-2 py-1 text-sm font-mono text-blue-700"
                                        value={def.variable}
                                        onChange={(e) => updateCharacterDefinition(def.id, { variable: e.target.value })}
                                        placeholder="e.g. s"
                                    />
                                </div>
                                <div className="col-span-5">
                                    <input 
                                        className="w-full bg-gray-50 border border-gray-300 rounded px-2 py-1 text-sm"
                                        value={def.name}
                                        onChange={(e) => updateCharacterDefinition(def.id, { name: e.target.value })}
                                        placeholder="e.g. Sylvie"
                                    />
                                </div>
                                <div className="col-span-4 flex gap-2">
                                     <input 
                                        type="color"
                                        className="w-8 h-8 rounded cursor-pointer border-none bg-transparent"
                                        value={def.color}
                                        onChange={(e) => updateCharacterDefinition(def.id, { color: e.target.value })}
                                    />
                                    <input 
                                        className="flex-1 bg-gray-50 border border-gray-300 rounded px-2 py-1 text-xs font-mono"
                                        value={def.color}
                                        onChange={(e) => updateCharacterDefinition(def.id, { color: e.target.value })}
                                        placeholder="#ffffff"
                                    />
                                </div>
                                <div className="col-span-1 text-right">
                                    <button 
                                        onClick={() => deleteCharacterDefinition(def.id)}
                                        className="text-gray-400 hover:text-red-500"
                                    >
                                        <Trash2 className="w-4 h-4" />
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                    <div className="p-4 border-t border-gray-200 bg-gray-50 flex justify-end">
                        <button 
                            onClick={addCharacterDefinition}
                            className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded shadow-sm transition-colors text-sm font-medium"
                        >
                            <Plus className="w-4 h-4" /> 添加新角色
                        </button>
                    </div>
                </div>
            </div>
        )}

        {/* Asset Preview Overlay */}
        {showAssetPreview && (
            <div className="absolute inset-0 bg-white/90 backdrop-blur z-50 p-8 flex flex-col">
                <div className="bg-white rounded-lg shadow-2xl ring-1 ring-gray-200 overflow-hidden flex flex-col h-full max-w-5xl mx-auto w-full">
                    <div className="flex justify-between items-center p-4 border-b border-gray-100 bg-gray-50/50">
                        <div className="flex items-center gap-2 text-purple-700">
                             <List className="w-5 h-5" />
                             <h2 className="text-lg font-bold text-gray-800">美术资源需求清单</h2>
                        </div>
                        <button onClick={() => setShowAssetPreview(false)} className="text-gray-500 hover:text-gray-800 font-medium text-sm">关闭</button>
                    </div>
                    <div className="flex-1 overflow-auto bg-gray-50 p-6 grid grid-cols-1 md:grid-cols-3 gap-6">
                        
                        {/* Backgrounds Column */}
                        <div className="bg-white rounded border border-gray-200 flex flex-col shadow-sm">
                            <div className="p-3 border-b border-gray-100 bg-purple-50 font-bold text-gray-700 flex items-center gap-2">
                                <ImageIcon className="w-4 h-4 text-purple-600" /> 背景
                                <span className="bg-purple-200 text-purple-800 text-[10px] px-1.5 py-0.5 rounded-full ml-auto">{assetRequirements.backgrounds.length}</span>
                            </div>
                            <div className="p-2 space-y-1 overflow-y-auto flex-1">
                                {assetRequirements.backgrounds.length === 0 && <span className="text-gray-400 text-xs p-2 block">无背景需求</span>}
                                {assetRequirements.backgrounds.map(img => (
                                    <div key={img} className="px-3 py-2 bg-gray-50 rounded text-sm font-mono text-gray-700 border border-gray-100 select-all">
                                        {img}
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* Sprites Column */}
                        <div className="bg-white rounded border border-gray-200 flex flex-col shadow-sm">
                            <div className="p-3 border-b border-gray-100 bg-blue-50 font-bold text-gray-700 flex items-center gap-2">
                                <User className="w-4 h-4 text-blue-600" /> 立绘/演出
                                <span className="bg-blue-200 text-blue-800 text-[10px] px-1.5 py-0.5 rounded-full ml-auto">{assetRequirements.sprites.length}</span>
                            </div>
                            <div className="p-2 space-y-1 overflow-y-auto flex-1">
                                {assetRequirements.sprites.length === 0 && <span className="text-gray-400 text-xs p-2 block">无立绘需求</span>}
                                {assetRequirements.sprites.map(img => (
                                    <div key={img} className="px-3 py-2 bg-gray-50 rounded text-sm font-mono text-gray-700 border border-gray-100 select-all">
                                        {img}
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* Side Images Column */}
                        <div className="bg-white rounded border border-gray-200 flex flex-col shadow-sm">
                            <div className="p-3 border-b border-gray-100 bg-green-50 font-bold text-gray-700 flex items-center gap-2">
                                <CircleUser className="w-4 h-4 text-green-600" /> 头像/侧边栏
                                <span className="bg-green-200 text-green-800 text-[10px] px-1.5 py-0.5 rounded-full ml-auto">{assetRequirements.sideImages.length}</span>
                            </div>
                            <div className="p-2 space-y-1 overflow-y-auto flex-1">
                                {assetRequirements.sideImages.length === 0 && <span className="text-gray-400 text-xs p-2 block">无头像需求</span>}
                                {assetRequirements.sideImages.map(img => (
                                    <div key={img} className="px-3 py-2 bg-gray-50 rounded text-sm font-mono text-gray-700 border border-gray-100 select-all">
                                        {img}
                                    </div>
                                ))}
                            </div>
                        </div>

                    </div>
                </div>
            </div>
        )}

        {/* Code Preview Overlay */}
        {showCodePreview && (
            <div className="absolute inset-0 bg-white/90 backdrop-blur z-50 p-8 flex flex-col">
                <div className="bg-white rounded-lg shadow-2xl ring-1 ring-gray-200 overflow-hidden flex flex-col h-full max-w-4xl mx-auto w-full">
                    <div className="flex justify-between items-center p-4 border-b border-gray-100 bg-gray-50/50">
                        <h2 className="text-lg font-bold text-gray-800">Ren'Py 代码预览</h2>
                        <button onClick={() => setShowCodePreview(false)} className="text-gray-500 hover:text-gray-800 font-medium text-sm">关闭</button>
                    </div>
                    <div className="flex-1 overflow-auto bg-gray-50 p-6 font-mono text-sm text-gray-700 leading-relaxed">
                        <pre>{generateRenPyCode(project)}</pre>
                    </div>
                </div>
            </div>
        )}
      </div>
    </div>
  );
}