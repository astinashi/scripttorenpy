import { ProjectData, ScriptLabel, ScriptBlock } from '../types';

export const generateRenPyCode = (project: ProjectData): string => {
  let output = `# 由 RenPy 可视化编辑器生成\n\n`;

  // Helper to escape quotes
  const safeText = (text: string) => text.replace(/"/g, '\\"');

  // 1. Generate Character Definitions
  if (project.characterDefinitions && project.characterDefinitions.length > 0) {
      output += `# 角色定义\n`;
      project.characterDefinitions.forEach(char => {
          const colorPart = char.color ? `, color="${char.color}"` : '';
          // We assume the image tag is the variable name to enable Side Images (e.g. image="s")
          // This allows 's happy "text"' to trigger 'image side s happy'
          const imagePart = `, image="${char.variable}"`; 
          output += `define ${char.variable} = Character("${safeText(char.name)}"${colorPart}${imagePart})\n`;
      });
      output += `\n`;
  }

  // 2. Generate Labels
  project.labels.forEach((label) => {
    output += `label ${label.name}:\n`;

    if (label.blocks.length === 0) {
        output += `    pass\n`;
    }

    // Optimization: Track current visual state
    // For 'show' statements
    let currentVisuals: Record<string, string> = {};
    // For 'dialogue' side images (Key: Character Variable, Value: Last Expression)
    let currentSideImages: Record<string, string> = {};

    label.blocks.forEach((block) => {
      switch (block.type) {
        case 'scene':
          // Scene clears all layers and thus the state
          currentVisuals = {};
          // Scene usually implies a significant break, but side images strictly belong to the Character object state.
          // However, for code cleanliness, we often reset tracking on scene change to ensure explicit states.
          currentSideImages = {}; 
          output += `    scene ${block.image || 'black'}\n`;
          break;
        case 'show': {
          const imgName = block.image || 'eileen';
          const expr = block.expression ? ` ${block.expression}` : '';
          const fullCmd = `${imgName}${expr}`;
          const tag = imgName.split(' ')[0]; // Extract tag (e.g. "sylvie" from "sylvie smile")

          // Check if this exact image state is already active
          if (currentVisuals[tag] === fullCmd) {
              // Skip generating redundant code
              break; 
          }

          // Update state and output code
          currentVisuals[tag] = fullCmd;
          output += `    show ${fullCmd}\n`;
          break;
        }
        case 'hide': {
          const imgName = block.image || '';
          const tag = imgName.split(' ')[0];
          
          if (tag) {
             delete currentVisuals[tag];
          }
          output += `    hide ${imgName}\n`;
          break;
        }
        case 'dialogue':
          if (block.character) {
            const requestedSide = block.sideImage || '';
            const currentSide = currentSideImages[block.character] || '';
            let sideAttr = '';

            // Logic: 
            // 1. If user provided an attribute, checks if it's different from the last one.
            // 2. If it is different, output it and update state.
            // 3. If it is the same, output nothing (inherit).
            // 4. If user provided NOTHING, output nothing (inherit).

            if (requestedSide && requestedSide !== currentSide) {
                sideAttr = ` ${requestedSide}`;
                currentSideImages[block.character] = requestedSide;
            } 
            // Note: If requestedSide is empty, we assume intent is "keep previous", so we do nothing.
            // If requestedSide === currentSide, it's redundant, so we do nothing.

            output += `    ${block.character}${sideAttr} "${safeText(block.text || '')}"\n`;
          } else {
            output += `    "${safeText(block.text || '')}"\n`;
          }
          break;
        case 'menu':
          output += `    menu:\n`;
          
          // Add optional prompt/say statement inside menu
          if (block.text) {
              const charStr = block.character ? `${block.character} ` : '';
              
              // Handle side images in menu prompts too
              let sideAttr = '';
              if (block.character) {
                  const requestedSide = block.sideImage || '';
                  const currentSide = currentSideImages[block.character] || '';
                  if (requestedSide && requestedSide !== currentSide) {
                      sideAttr = ` ${requestedSide}`;
                      currentSideImages[block.character] = requestedSide;
                  }
              }

              output += `        ${charStr}${sideAttr}"${safeText(block.text)}"\n\n`;
          }

          if (block.choices && block.choices.length > 0) {
            block.choices.forEach((choice) => {
              output += `        "${safeText(choice.text)}":\n`;
              output += `            jump ${choice.jumpLabel}\n`;
            });
          } else {
             output += `        "No options configured":\n            pass\n`;
          }
          break;
        case 'jump':
          output += `    jump ${block.target || 'start'}\n`;
          break;
        case 'python':
            if (block.text) {
                const lines = block.text.split('\n');
                lines.forEach(line => {
                    output += `    $ ${line}\n`;
                });
            }
          break;
      }
    });

    // Ensure there is a return or jump at the end of a label if not present (soft rule)
    output += `    return\n\n`;
  });

  return output;
};